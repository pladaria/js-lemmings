import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import definition from "../src/games/xmas-1991/configuration.mjs";
import { AdlibBank } from "../src/engines/classic/audio/bank.mjs";
import { AdlibPlayer } from "../src/engines/classic/audio/player.mjs";
import { AdlibSequencer } from "../src/engines/classic/audio/sequencer.mjs";
import { readAnimations } from "../src/engines/classic/assets/animations.mjs";
import { readArchive } from "../src/engines/classic/assets/archive.mjs";
import { loadLevel } from "../src/engines/classic/assets/levels.mjs";
import { AssetRepository } from "../src/engines/classic/assets/repository.mjs";
import { AccessCodes } from "../src/engines/classic/engine/codes.mjs";
import { GameSession } from "../src/engines/classic/engine/session.mjs";
import { ClassicGame } from "../src/engines/classic/game.mjs";
import { main as originalMain } from "./helpers.mjs";
import { withClassicApp } from "./classic-app-helper.mjs";

const repository = new AssetRepository(definition);
repository.read = async (name) => new Uint8Array(await readFile(new URL(name, repository.baseURL)));
const main = readArchive(await repository.read("main.dat"));
const bank = new AdlibBank(await repository.read("adlib.dat"), definition.audio.bank);

test("Xmas completion stays in results and restarts the demo without a separate ending", async () => {
    await withClassicApp(definition, async ({ app, settle, pointer }) => {
        const messages = [];
        const text = app.renderer.text.bind(app.renderer);
        app.renderer.text = (message, x, y, options) => {
            messages.push({ message, x, y });
            text(message, x, y, options);
        };
        for (const [mode, nextPrompt, menuPrompt] of [
            [
                "Mouse",
                "Press left mouse button for next level",
                "Press right mouse button for menu",
            ],
            ["Joystick", "Press button 1 for next level", "Press button 2 for menu"],
            ["Keyboard", "Press Space for next level", "Press Return for menu"],
        ]) {
            app.inputMode = mode;
            await app.preview(3);
            settle();
            app.game.saved = app.game.level.total;
            app.finish();
            settle();
            assert.equal(app.screen, "results");
            assert.equal(app.levelIndex, 0);
            assert.equal(app.rating, 0);
            assert.equal(app.progress.value.level, 0);
            messages.length = 0;
            app.renderScreen(0);
            assert.ok(
                messages.some(({ message, y }) => message === "You rescued 100%" && y === 48),
            );
            assert.ok(
                messages.some(({ message, y }) => message.startsWith("You needed") && y === 64),
            );
            assert.ok(
                messages.some(
                    ({ message, x, y }) =>
                        message === "CONGRATULATIONS You have completed all" &&
                        x === 0 &&
                        y === 112,
                ),
            );
            assert.ok(
                messages.some(({ message }) => message === "Buy Oh! No More Lemmings to try"),
            );
            assert.ok(messages.some(({ message, y }) => message === nextPrompt && y === 288));
            assert.ok(messages.some(({ message, y }) => message === menuPrompt && y === 304));
            assert.ok(!messages.some(({ message }) => message.includes("Access Code")));
            assert.ok(!messages.some(({ message }) => message.startsWith("Superb!")));
            // Return to the title without losing the reset selection.
            app.onKey({ code: "Enter", key: "Enter", preventDefault() {} });
            settle();
            assert.equal(app.screen, "menu");
            assert.equal(app.levelIndex, 0);
        }
        // A left click continues directly to the first level, with no second results/ending page.
        app.inputMode = "Mouse";
        await app.preview(3);
        settle();
        app.game.saved = app.game.level.required;
        app.finish();
        settle();
        const next = app.next.bind(app);
        let continuation;
        app.next = () => (continuation = next());
        pointer("pointerdown", 320, 288);
        pointer("pointerup", 320, 288);
        await continuation;
        app.next = next;
        settle();
        assert.equal(app.screen, "preview");
        assert.equal(app.game.level.index, 0);

        // Failure must keep the last level available for retry, without the completion text.
        await app.preview(3);
        settle();
        app.finish();
        settle();
        messages.length = 0;
        app.renderScreen(0);
        assert.equal(app.screen, "results");
        assert.ok(!messages.some(({ message }) => message.startsWith("CONGRATULATIONS")));
        await app.next();
        settle();
        assert.equal(app.game.level.index, 3);
    });
});

test("Xmas loads the four original sections, snow and rock styles without alternate headers", async () => {
    const names = [
        "Merry Christmas Mr Lemming",
        "Christmas Bonus",
        "Time waits for no Lemming",
        "This Corrosion",
    ];
    const reads = [];
    const assets = new AssetRepository(definition);
    assets.read = async (name) => {
        reads.push(name);
        return repository.read(name);
    };
    for (let index = 0; index < 4; index++) {
        const level = await loadLevel(assets, index);
        assert.equal(level.name, names[index]);
        assert.equal(level.number, index + 1);
        assert.equal(level.rating, "Xmas");
        assert.equal(level.total, 50);
        assert.equal(level.style, index < 2 ? 2 : 0);
        const game = await GameSession.create(assets, level, main, { effect() {}, stop() {} });
        assert.ok(game.terrain.solid.some(Boolean));
        assert.equal(game.objects.filter((object) => object.entrance).length, 1);
        for (let i = 0; i < 53; i++) game.tick();
        assert.equal(game.released, 0);
        game.tick();
        assert.equal(game.released, 1);
        const clock = game.remaining;
        for (let i = 0; i < 17; i++) game.tick();
        assert.equal(game.remaining, clock - 1);
        for (let i = 0; i < 1000; i++) game.tick();
        assert.ok(game.released > 10);
        assert.ok(game.entities().every((lemming) => Number.isInteger(lemming.x)));
        const animations = readAnimations(main[0].data, game.palette);
        assert.equal(animations.building.length, 32);
        assert.deepEqual(game.palette[1], [210, 32, 32]);
        assert.ok(
            animations.walking[0].rgba.some(
                (value, i, pixels) =>
                    i % 4 === 0 && value === 210 && pixels[i + 1] === 32 && pixels[i + 3] === 255,
            ),
        );
    }
    assert.ok(reads.every((name) => /^(level000|ground[02]o|vgagr[02])\.dat$/.test(name)));
    await assert.rejects(loadLevel(assets, 4), RangeError);
    assert.notDeepEqual(main[0].data, originalMain[0].data);
    assert.notDeepEqual(main[6].data, originalMain[6].data);
});

test("Xmas codes use their own seed and stay within the four-level campaign", () => {
    const codes = new AccessCodes(definition.tables.codeSeed, 4);
    assert.equal(String.fromCharCode(...definition.tables.codeSeed.slice(0, 10)), "AJHLDHBBCJ");
    for (let level = 0; level < 4; level++)
        for (let variant = 0; variant < 16; variant++)
            for (const percent of [0, 1, 50, 100])
                assert.deepEqual(codes.decode(codes.encode(level, percent, variant)), {
                    level,
                    variant,
                });
    assert.equal(codes.decode("AAAAAAAAAA"), null);
    assert.throws(() => codes.encode(4), RangeError);
});

test("the Xmas AdLib dialect plays three looping songs, five music channels and all effects", () => {
    assert.deepEqual(
        bank.songs.map((song) => song.channelLists.length),
        [5, 5, 3],
    );
    for (let id = 1; id <= 3; id++) {
        let notes = 0;
        const sequencer = new AdlibSequencer(bank, (register, value) => {
            if (register >= 0xb0 && register <= 0xb8 && value & 32) notes++;
        });
        sequencer.playSong(id);
        for (let i = 0; i < 20000; i++) sequencer.tick();
        assert.ok(notes > 1000);
        assert.ok(sequencer.channels.some((channel) => channel.active));
    }
    const peak = (samples) => {
        let result = 0;
        for (const sample of samples) {
            assert.ok(Number.isFinite(sample));
            result = Math.max(result, Math.abs(sample));
        }
        return result;
    };
    for (let id = 1; id <= 18; id++) {
        const player = new AdlibPlayer(bank, 24000);
        player.command({ type: "effect", id });
        const samples = new Float32Array(48000);
        player.render(samples);
        assert.ok(peak(samples) > 0.001 && peak(samples) < 1);
        assert.ok(player.sequencer.channels.every((channel) => !channel.active));
    }
    const player = new AdlibPlayer(bank, 24000);
    player.command({ type: "music", id: 1 });
    player.command({ type: "effect", id: 18 });
    const samples = new Float32Array(24000);
    player.render(samples);
    assert.ok(peak(samples) > 0.01 && peak(samples) < 1);
    assert.ok(player.sequencer.channels.slice(0, 5).every((channel) => channel.active));
});

test("Xmas menus, codes, progression and shared input improvements work through ClassicGame", async () => {
    const globals = [
        "window",
        "document",
        "ImageData",
        "requestAnimationFrame",
        "cancelAnimationFrame",
        "localStorage",
    ];
    const previous = new Map(globals.map((name) => [name, globalThis[name]]));
    let app;
    try {
        const saved = new Map();
        globalThis.localStorage = {
            getItem: (key) => saved.get(key),
            setItem: (key, value) => saved.set(key, value),
        };
        globalThis.window = new EventTarget();
        globalThis.document = Object.assign(new EventTarget(), { hidden: false });
        globalThis.ImageData = class {
            constructor(data, width, height) {
                Object.assign(this, { data, width, height });
            }
        };
        globalThis.requestAnimationFrame = () => 1;
        globalThis.cancelAnimationFrame = () => {};
        const capture = new Set();
        const canvas = Object.assign(new EventTarget(), {
            width: 640,
            height: 350,
            style: {},
            focus() {},
            getContext: () => ({ putImageData() {} }),
            getBoundingClientRect: () => ({
                left: 0,
                top: 0,
                width: canvas.width,
                height: canvas.height,
            }),
            setPointerCapture: (id) => capture.add(id),
            hasPointerCapture: (id) => capture.has(id),
            releasePointerCapture: (id) => capture.delete(id),
        });
        let presents = 0;
        const effect = { present: () => presents++, sourcePoint: (x, y) => ({ x, y }) };
        app = new ClassicGame(canvas, { definition, effect, musicVolume: 0.4, effectsVolume: 0.8 });
        app.repository.read = repository.read;
        let now = 0;
        const settle = () => {
            for (let i = 0; i < 10 && app.fade.active; i++) {
                app.frame(now);
                now += 500;
            }
            assert.equal(app.fade.active, false);
        };
        await app.start();
        settle();
        assert.equal(app.screen, "menu");
        assert.equal(canvas.width, 640);
        assert.ok(presents > 0);
        assert.equal(app.edgeScroll, false);
        assert.equal(app.audio.musicVolume, 0.4);
        assert.equal(app.audio.effectsVolume, 0.8);
        assert.ok(app.renderer.menuScroller.cranks[0].length === 16);
        assert.ok(definition.tables.scroller.some((chunk) => chunk.text.includes("Xmas")));
        assert.ok(definition.tables.congratulations[0].text.includes("CONGRATULATIONS"));
        assert.ok(!definition.tables.congratulations.some((line) => /Mayhem/.test(line.text)));
        app.code = app.codes.encode(1);
        app.enterCode();
        assert.equal(app.levelIndex, 1);
        await app.preview();
        settle();
        assert.equal(app.game.level.name, "Christmas Bonus");
        app.setScreen("game");
        settle();
        assert.equal(app.audio.track, 1);
        assert.equal(canvas.width, 320);
        app.game.view = 400;
        const pointer = (type, x, y, options = {}) =>
            canvas.dispatchEvent(
                Object.assign(new Event(type, { cancelable: true }), {
                    pointerId: 1,
                    clientX: x,
                    clientY: y,
                    button: 0,
                    buttons: type === "pointerup" ? 0 : 1,
                    ...options,
                }),
            );
        pointer("wheel", 100, 100, { deltaY: 120 });
        assert.equal(app.game.view, 432);
        pointer("wheel", 100, 100, { deltaY: -120 });
        assert.equal(app.game.view, 400);
        pointer("pointerdown", 100, 100, { button: 1, buttons: 4 });
        pointer("pointermove", 99, 100, { buttons: 4 });
        assert.equal(app.game.view, 401);
        pointer("pointerup", 99, 100, { button: 1 });
        pointer("pointerdown", 100, 100, { pointerType: "touch" });
        pointer("pointerdown", 200, 100, { pointerType: "touch", pointerId: 2 });
        pointer("pointermove", 98, 100, { pointerType: "touch" });
        assert.equal(app.game.view, 402);
        pointer("pointerup", 98, 100, { pointerType: "touch" });
        pointer("pointerup", 200, 100, { pointerType: "touch", pointerId: 2 });
        pointer("pointerdown", 240, 185);
        const minimapView = app.game.view;
        pointer("pointermove", 245, 185);
        assert.ok(app.game.view > minimapView);
        pointer("pointerup", 245, 185);
        const rate = app.game.releaseRate;
        pointer("pointerdown", 20, 185);
        assert.equal(app.game.releaseRate, rate + 1);
        app.repeatReleaseRate(app.releaseRateHold.nextRepeat + 100);
        assert.equal(app.game.releaseRate, rate + 4);
        pointer("pointerup", 20, 185);
        pointer("pointerdown", 100, 100, { button: 2, buttons: 2 });
        assert.equal(app.fastForwardPointer, 1);
        pointer("pointerup", 100, 100, { button: 2 });
        assert.equal(app.fastForwardPointer, null);
        app.game.saved = app.game.level.required;
        app.finish();
        settle();
        assert.equal(app.screen, "results");
        assert.equal(app.levelIndex, 2);
        await app.next();
        settle();
        app.setScreen("game");
        settle();
        assert.equal(app.audio.track, 2);
        await app.preview(3);
        settle();
        app.game.saved = 50;
        app.finish();
        settle();
        assert.equal(app.screen, "results");
        assert.equal(app.progress.value.level, 0);
        assert.equal(app.progress.value.unlocked, 3);
        await app.next();
        settle();
        assert.equal(app.screen, "preview");
        assert.equal(app.game.level.index, 0);
        const restored = new ClassicGame(canvas, { definition });
        assert.equal(restored.progress.value.best[3], 100);
        restored.destroy();
        assert.ok(saved.has("js-lemmings.progress.xmas-1991"));
        assert.ok(!saved.has("lemmings.vga.progress.v1"));
    } finally {
        app?.destroy();
        for (const [name, value] of previous)
            if (value === undefined) delete globalThis[name];
            else globalThis[name] = value;
    }
});
