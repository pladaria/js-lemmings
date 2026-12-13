import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import definition from "../src/games/oh-no-more-lemmings/configuration.mjs";
import { AssetRepository } from "../src/engines/classic/assets/repository.mjs";
import { readArchive } from "../src/engines/classic/assets/archive.mjs";
import { loadLevel } from "../src/engines/classic/assets/levels.mjs";
import { readAnimations } from "../src/engines/classic/assets/animations.mjs";
import { GameSession } from "../src/engines/classic/engine/session.mjs";
import { ClassicGame } from "../src/engines/classic/game.mjs";
import { AccessCodes } from "../src/engines/classic/engine/codes.mjs";
import { FixedClock } from "../src/platform/clock.mjs";
import { AdlibBank } from "../src/engines/classic/audio/bank.mjs";
import { AdlibPlayer } from "../src/engines/classic/audio/player.mjs";
import { AdlibSequencer } from "../src/engines/classic/audio/sequencer.mjs";
import { withClassicApp } from "./classic-app-helper.mjs";

const repository = new AssetRepository(definition);
repository.read = async (name) => new Uint8Array(await readFile(new URL(name, repository.baseURL)));
const main = readArchive(await repository.read("main.dat"));
const bank = new AdlibBank(await repository.read("adlib.dat"), definition.audio.bank);

test("Oh No loads the full ordered campaign and all four original styles", async () => {
    assert.deepEqual(
        [...definition.tables.levelOrder].sort((a, b) => a - b),
        Array.from({ length: 100 }, (_, i) => i + 1),
    );
    const firstNames = [
        "Down And Out Lemmings",
        'Quote: "That`s a good level"',
        "PoP YoR ToP!!!",
        "LeMming ToMato KetchUp fAcilitY",
        "Tubular Lemmings",
    ];
    const styles = new Set();
    const fast = [];
    for (let index = 0; index < 100; index++) {
        const level = await loadLevel(repository, index);
        if (index % 20 === 0) assert.equal(level.name, firstNames[index / 20]);
        assert.equal(level.rating, definition.ratings[Math.floor(index / 20)].name);
        assert.equal(level.number, (index % 20) + 1);
        if (level.superLemming) fast.push(index);
        styles.add(level.style);
        const game = await GameSession.create(repository, level, main, { effect() {}, stop() {} });
        assert.ok(game.terrain.solid.some(Boolean));
        assert.ok(game.objects.some((object) => object.entrance));
        for (let tick = 0; tick < 250; tick++) game.tick();
        assert.ok(game.released > 0);
        assert.ok(
            game
                .entities()
                .every((lemming) => Number.isInteger(lemming.x) && Number.isInteger(lemming.y)),
        );
        assert.equal(readAnimations(main[0].data, game.palette).walking.length, 18);
    }
    assert.deepEqual([...styles].sort(), [0, 1, 2, 3]);
    assert.deepEqual(fast, [61]);
    assert.equal((await loadLevel(repository, 99)).name, "LOoK BeFoRe YoU LeAp!");
    await assert.rejects(loadLevel(repository, 100), RangeError);
});

test("Oh No codes use their own seed, five ratings and a 100-level bound", () => {
    const codes = new AccessCodes(definition.tables.codeSeed, 100);
    assert.equal(String.fromCharCode(...definition.tables.codeSeed.slice(0, 10)), "AHPTDHBBAD");
    for (let level = 0; level < 100; level++)
        for (const variant of [0, 5, 15])
            for (const percent of [0, 50, 100])
                assert.deepEqual(codes.decode(codes.encode(level, percent, variant)), {
                    level,
                    variant,
                });
    assert.equal(codes.decode("AAAAAAAAAA"), null);
    assert.throws(() => codes.encode(100), RangeError);
});

test("SUPERLEMMING follows VGA cadence independently of browser refresh and fast forward", () => {
    const app = {
        definition,
        screen: "game",
        game: { level: { superLemming: true } },
        fastForwardPointer: null,
    };
    for (const refresh of [30, 60, 120, 144]) {
        let updates = 0;
        const clock = new FixedClock();
        for (let frame = 0; frame <= refresh; frame++)
            clock.advance(
                (frame * 1000) / refresh,
                () => updates++,
                ClassicGame.prototype.simulationSpeed.call(app),
            );
        assert.equal(updates, 70);
    }
    app.fastForwardPointer = 1;
    assert.equal(ClassicGame.prototype.simulationSpeed.call(app), 70 / 17);
    app.game.level.superLemming = false;
    assert.equal(ClassicGame.prototype.simulationSpeed.call(app), 60 / 17);
    app.fastForwardPointer = null;
    assert.equal(ClassicGame.prototype.simulationSpeed.call(app), 1);
});

test("Oh No plays six six-channel songs with its volume command and shallow modulation", () => {
    assert.deepEqual(
        bank.songs.map((song) => song.channelLists.length),
        Array(6).fill(6),
    );
    for (let id = 1; id <= 6; id++) {
        const registers = new Map();
        let notes = 0;
        const sequencer = new AdlibSequencer(bank, (register, value) => {
            registers.set(register, value);
            if (register >= 0xb0 && register <= 0xb8 && value & 32) notes++;
        });
        sequencer.playSong(id);
        for (let i = 0; i < 20000; i++) sequencer.tick();
        assert.ok(notes > 2000);
        assert.equal(registers.get(0xbd), 0);
        assert.ok(sequencer.channels.slice(0, 6).every((channel) => channel.active));
    }
    const sequencer = new AdlibSequencer(bank, () => {});
    sequencer.playSong(1);
    for (let i = 0; i < 4; i++) {
        sequencer.queueEffect(13);
        sequencer.tick();
    }
    assert.deepEqual(
        sequencer.channels.filter((channel) => channel.effect).map((c) => c.index),
        [6, 7, 8],
    );
    assert.equal(sequencer.pendingEffect, 13);
});

test("the shared sixth voice follows the driver's instrument-bank boundary", () => {
    const sequencer = new AdlibSequencer(bank, () => {});
    sequencer.playSong(1);
    const instruments = bank.songs[0].instruments;
    sequencer.stop();
    for (let i = 0; i < 4; i++) {
        sequencer.queueEffect(13);
        sequencer.tick();
    }
    const instrument = bank.byte(bank.effects[12]) - 0xa0;
    assert.deepEqual(sequencer.channels[5].instrument, bank.instrument(instruments, instrument));
    assert.deepEqual(sequencer.channels[6].instrument, bank.effectInstrument(instrument));
    assert.notDeepEqual(sequencer.channels[5].instrument, sequencer.channels[6].instrument);
    const player = new AdlibPlayer(bank, 24000);
    player.command({ type: "music", id: 1 });
    player.command({ type: "stop" });
    assert.equal(player.sequencer.musicInstruments, instruments);
});

function peak(samples) {
    let result = 0;
    for (const sample of samples) {
        assert.ok(Number.isFinite(sample));
        result = Math.max(result, Math.abs(sample));
    }
    return result;
}

test("all Oh No effects finish and the music mix attenuates all six voices", () => {
    for (let id = 1; id <= 18; id++) {
        const player = new AdlibPlayer(bank, 24000);
        player.command({ type: "effect", id });
        const samples = new Float32Array(48000);
        player.render(samples);
        assert.ok(peak(samples) > 0.001 && peak(samples) < 1);
        assert.ok(player.sequencer.channels.every((channel) => !channel.active));
    }
    const loud = new AdlibPlayer(bank, 24000, { musicVolume: 1, effectsVolume: 1 });
    const quiet = new AdlibPlayer(bank, 24000, { musicVolume: 0.25, effectsVolume: 1 });
    for (const player of [loud, quiet]) player.command({ type: "music", id: 2 });
    const reference = new Float32Array(24000);
    const actual = new Float32Array(24000);
    loud.render(reference);
    quiet.render(actual);
    assert.ok(peak(reference) > 0.01);
    for (let i = 0; i < reference.length; i++)
        assert.ok(Math.abs(actual[i] - reference[i] * 0.25) < 1e-7);
    assert.ok(quiet.synth.channels.slice(0, 6).every((channel) => channel.gain === 0.25));
    quiet.command({ type: "effect", id: 18 });
    quiet.render(actual);
    assert.equal(quiet.synth.channels[8].gain, 1);
});

test("Oh No keeps its menus, ending, independent progress and shared improvements", async () => {
    await withClassicApp(definition, async ({ app, storage, settle, pointer, presentations }) => {
        assert.equal(app.screen, "menu");
        assert.equal(app.edgeScroll, false);
        assert.equal(app.renderer.menuData.length, 0x18400);
        const frames = new Set();
        for (let rating = 0; rating < 5; rating++) {
            app.changeRating(rating - app.rating);
            app.renderer.menu(app, 0);
            const region = [];
            for (let y = 145; y < 172; y++) {
                const start = (y * 640 + 486) * 4;
                region.push(...app.renderer.surface.rgba.slice(start, start + 72 * 4));
            }
            frames.add(Buffer.from(region).toString("base64"));
            assert.equal(app.levelIndex, rating * 20);
        }
        assert.equal(frames.size, 5);
        app.code = app.codes.encode(61);
        app.enterCode();
        await app.preview();
        settle();
        assert.equal(app.game.level.name, "Inroducing SUPERLEMMING");
        app.setScreen("game");
        settle();
        app.clock.reset();
        app.frame(0);
        app.frame(1000);
        assert.equal(app.game.tickCount, 70);
        assert.equal(app.audio.track, 1);
        app.game.paused = true;
        app.frame(2000);
        assert.equal(app.game.tickCount, 70);
        app.game.paused = false;
        app.game.view = 400;
        pointer("wheel", 100, 100, { deltaY: 120 });
        assert.equal(app.game.view, 432);
        pointer("pointerdown", 100, 100, { button: 1, buttons: 4 });
        pointer("pointermove", 99, 100, { buttons: 4 });
        assert.equal(app.game.view, 433);
        pointer("pointerup", 99, 100, { button: 1 });
        const rate = app.game.releaseRate;
        pointer("pointerdown", 20, 185);
        // Use an exact deadline rather than a fractional performance.now() boundary.
        app.releaseRateHold.nextRepeat = 1000;
        app.repeatReleaseRate(1100);
        assert.equal(app.game.releaseRate, Math.min(99, rate + 4));
        pointer("pointerup", 20, 185);
        assert.ok(presentations() > 0);
        await app.preview(99);
        settle();
        app.game.saved = app.game.level.total;
        app.finish();
        settle();
        assert.equal(app.screen, "congratulations");
        assert.equal(app.progress.value.unlocked, 99);
        const texts = [];
        app.renderer.text = (text) => texts.push(text);
        app.renderer.congratulations("Keyboard");
        assert.ok(texts.some((text) => text.includes("The Lemmings Saga continues")));
        assert.ok(texts.includes("Press Space to continue"));
        assert.ok(!texts.some((text) => text.includes("Mayhem")));
        assert.ok(storage.has("js-lemmings.progress.oh-no-more-lemmings"));
        assert.ok(!storage.has("js-lemmings.progress.lemmings"));
        assert.ok(!storage.has("lemmings.vga.progress.v1"));
        assert.ok(!storage.has("js-lemmings.progress.xmas-1991"));
    });
});
