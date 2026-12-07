import assert from "node:assert/strict";
import { test } from "node:test";

import { AdlibBank } from "../src/engines/classic/audio/bank.mjs";
import { Opl2Synth } from "../src/audio/opl2.mjs";
import { AdlibPlayer } from "../src/engines/classic/audio/player.mjs";
import { ADLIB_TICK_HZ, AdlibSequencer } from "../src/engines/classic/audio/sequencer.mjs";
import { AdlibAudio } from "../src/engines/classic/audio/output.mjs";
import { Lemming } from "../src/engines/classic/engine/lemming.mjs";
import { LevelObject, Trigger } from "../src/engines/classic/engine/objects.mjs";
import { definition, createGame, repository, step } from "./helpers.mjs";

const bank = new AdlibBank(await repository.read("adlib.dat"), definition.audio.bank);

function peak(samples) {
    let value = 0;
    for (const sample of samples) {
        assert.ok(Number.isFinite(sample));
        value = Math.max(value, Math.abs(sample));
    }
    return value;
}

test("all original songs loop and all effects finish within the driver's channel budget", () => {
    assert.equal(bank.songs.length, 21);
    assert.equal(bank.effects.length, 18);
    for (let id = 1; id <= 21; id++) {
        let notes = 0;
        const sequencer = new AdlibSequencer(bank, (r, v) => {
            if (r >= 0xb0 && r <= 0xb8 && v & 32) notes++;
        });
        sequencer.playSong(id);
        for (let tick = 0; tick < 20000; tick++) sequencer.tick();
        assert.ok(notes > 100, `Song ${id} continues playing for over four minutes`);
        assert.ok(sequencer.channels.some((c) => c.active));
    }
    for (let id = 1; id <= 18; id++) {
        const player = new AdlibPlayer(bank, 48000);
        player.command({ type: "effect", id });
        const samples = new Float32Array(96000);
        player.render(samples);
        assert.ok(peak(samples) > 0.001, `Effect ${id} produces audio`);
        assert.ok(peak(samples) < 1, `Effect ${id} does not clip`);
        assert.ok(player.sequencer.channels.every((c) => !c.active));
    }
    const sequencer = new AdlibSequencer(bank, () => {});
    for (let i = 0; i < 4; i++) {
        sequencer.queueEffect(13);
        sequencer.tick();
    }
    assert.deepEqual(
        sequencer.channels.filter((c) => c.active).map((c) => c.index),
        [5, 6, 7, 8],
    );
    sequencer.queueEffect(4);
    sequencer.tick();
    assert.equal(sequencer.pendingEffect, 4);
    for (let i = 0; i < 200; i++) sequencer.tick();
    assert.equal(sequencer.pendingEffect, null);
    assert.ok(sequencer.channels.every((c) => !c.active));
});

test("audio timing is independent of render block size, pause and game simulation", () => {
    for (const sampleRate of [44100, 48000]) {
        const whole = new AdlibPlayer(bank, sampleRate);
        const chunks = new AdlibPlayer(bank, sampleRate);
        whole.command({ type: "music", id: 6 });
        chunks.command({ type: "music", id: 6 });
        const expected = new Float32Array(sampleRate),
            actual = new Float32Array(sampleRate);
        whole.render(expected);
        for (let i = 0; i < actual.length; i += 128)
            chunks.render(actual.subarray(i, Math.min(i + 128, actual.length)));
        assert.deepEqual(actual, expected);
        assert.ok(peak(actual) > 0.01);
        assert.equal(chunks.sequencer.ticks, Math.ceil(ADLIB_TICK_HZ));
        const before = chunks.sequencer.ticks;
        chunks.command({ type: "pause", paused: true });
        chunks.render(actual);
        assert.equal(peak(actual), 0);
        assert.equal(chunks.sequencer.ticks, before);
        chunks.command({ type: "pause", paused: false });
        chunks.command({ type: "mode", mode: 1 });
        chunks.render(actual);
        assert.equal(peak(actual), 0);
        chunks.command({ type: "effect", id: 12 });
        chunks.render(actual);
        assert.ok(peak(actual) > 0.001);
        chunks.command({ type: "mode", mode: 0 });
        chunks.command({ type: "effect", id: 12 });
        chunks.render(actual);
        assert.equal(peak(actual), 0);
        chunks.command({ type: "mode", mode: 3 });
        chunks.render(actual);
        assert.ok(peak(actual) > 0.001);
        chunks.command({ type: "stop" });
        chunks.render(actual);
        assert.equal(peak(actual), 0);
    }
});

test("music and overlapping builder warnings preserve their independent volume settings", () => {
    for (const [sampleRate, volumes] of [
        [44100, {}],
        [48000, {}],
        [48000, { musicVolume: 0.25, effectsVolume: 0.5 }],
        [48000, { musicVolume: 0, effectsVolume: 1 }],
        [48000, { musicVolume: 1, effectsVolume: 0 }],
        [48000, { musicVolume: 0, effectsVolume: 0 }],
    ]) {
        const music = new AdlibPlayer(bank, sampleRate);
        const effects = new AdlibPlayer(bank, sampleRate);
        const mixed = new AdlibPlayer(bank, sampleRate, volumes);
        // A mode change rebuilds the synth and must retain the configured mix.
        mixed.command({ type: "mode", mode: 1 });
        mixed.command({ type: "mode", mode: 3 });
        // Use unattenuated synths as references for both original signal amplitudes.
        for (const reference of [music, effects]) {
            reference.synth = new Opl2Synth(sampleRate);
            reference.sequencer.resetChip();
        }
        music.command({ type: "music", id: 6 });
        mixed.command({ type: "music", id: 6 });
        for (let part = 0; part < 4; part++) {
            if (part > 0) {
                effects.command({ type: "effect", id: 18 });
                mixed.command({ type: "effect", id: 18 });
            }
            const length = Math.floor(sampleRate / 4);
            const originalMusic = new Float32Array(length);
            const originalEffects = new Float32Array(length);
            const actual = new Float32Array(length);
            music.render(originalMusic);
            effects.render(originalEffects);
            mixed.render(actual);
            assert.ok(peak(originalMusic) > 0.01);
            if (part > 0) assert.ok(peak(originalEffects) > 0.01);
            for (let i = 0; i < length; i++) {
                const expected =
                    originalMusic[i] * (volumes.musicVolume ?? 0.75) +
                    originalEffects[i] * (volumes.effectsVolume ?? 1);
                assert.ok(Math.abs(actual[i] - expected) < 1e-7);
            }
        }
    }
});

test("OPL frequency, sustain and key-off work at both browser sample rates", () => {
    for (const sampleRate of [44100, 48000]) {
        const synth = new Opl2Synth(sampleRate);
        synth.write(0x20, 1);
        synth.write(0x23, 0x21);
        synth.write(0x40, 63);
        synth.write(0x43, 0);
        synth.write(0x63, 0xf0);
        synth.write(0x83, 0x0f);
        synth.write(0xa0, 580 & 255);
        synth.write(0xb0, 0x20 | (4 << 2) | (580 >>> 8));
        let previous = 0,
            crossings = 0;
        for (let i = 0; i < sampleRate; i++) {
            const value = synth.sample();
            if (previous < 0 && value >= 0) crossings++;
            previous = value;
        }
        assert.ok(Math.abs(crossings - 440) <= 1, `Expected A4, got ${crossings} Hz`);
        synth.write(0xb0, (4 << 2) | (580 >>> 8));
        for (let i = 0; i < sampleRate / 5; i++) synth.sample();
        assert.ok(Math.abs(synth.sample()) < 0.00001);
    }
});

test("audio initialization retains current state and discards stale events", async () => {
    let finishModule,
        processorOptions,
        closed = false,
        disconnected = false;
    const messages = [],
        errors = [];
    class Context {
        constructor() {
            this.audioWorklet = {
                addModule: () =>
                    new Promise((resolve) => {
                        finishModule = resolve;
                    }),
            };
        }
        resume() {
            return Promise.resolve();
        }
        close() {
            closed = true;
            return Promise.resolve();
        }
    }
    class Node {
        constructor(context, name, options) {
            processorOptions = options.processorOptions;
            this.port = { postMessage: (m) => messages.push(m) };
        }
        connect() {}
        disconnect() {
            disconnected = true;
        }
    }
    const audio = new AdlibAudio({
        definition: definition.audio,
        Context,
        Node,
        onError: (e) => errors.push(e),
        musicVolume: 0.4,
        effectsVolume: 0.8,
    });
    await audio.load(repository);
    audio.unlock();
    audio.unlock();
    audio.playMusic(6);
    audio.effect("explode");
    audio.stop();
    audio.pause(true);
    audio.mode = 1;
    finishModule();
    await audio.pending;
    assert.equal(processorOptions.musicVolume, 0.4);
    assert.equal(processorOptions.effectsVolume, 0.8);
    assert.deepEqual(processorOptions.bankLayout, definition.audio.bank);
    assert.deepEqual(messages, [
        { type: "mode", mode: 1 },
        { type: "pause", paused: true },
    ]);
    audio.effect("assign");
    audio.effect(17);
    assert.deepEqual(messages.slice(-2), [
        { type: "effect", id: 4 },
        { type: "effect", id: 17 },
    ]);
    audio.mode = 0;
    const length = messages.length;
    audio.effect("explode");
    assert.equal(messages.length, length);
    audio.destroy();
    assert.equal(closed, true);
    assert.equal(disconnected, true);
    assert.deepEqual(errors, []);
});

test("leaving a game ignores aborted audio startup while live failures remain visible", async () => {
    for (const leave of [false, true]) {
        const errors = [];
        let rejectModule, rejectResume;
        class Context {
            audioWorklet = {
                addModule: () =>
                    new Promise((resolve, reject) => {
                        rejectModule = reject;
                    }),
            };
            resume() {
                return new Promise((resolve, reject) => {
                    rejectResume = reject;
                });
            }
            close() {
                return Promise.resolve();
            }
        }
        const audio = new AdlibAudio({
            definition: definition.audio,
            Context,
            Node: class {},
            onError: (error) => errors.push(error),
        });
        await audio.load(repository);
        audio.unlock();
        const pending = audio.pending;
        if (leave) audio.destroy();
        const abort = new Error("Audio startup cancelled");
        rejectResume(abort);
        rejectModule(abort);
        await pending;
        assert.deepEqual(errors, leave ? [] : [abort, abort]);
        assert.equal(audio.node, undefined);
        if (!leave) audio.destroy();
    }
});

test("game events play entrance cues and original trap-specific sound IDs", async () => {
    const game = await createGame(0),
        events = [];
    game.audio.effect = (effect) => events.push([game.tickCount, effect]);
    step(game, 35);
    assert.deepEqual(events.slice(0, 2), [
        [15, "letsgo"],
        [35, "entrance"],
    ]);
    game.selectSkill(7);
    assert.equal(events.at(-1)[1], "select-skill");
    const graphic = game.graphics.objects.find((object) => object.trigger.type === Trigger.TRAP);
    assert.ok(graphic.soundId > 0);
    const trap = new LevelObject(
        { x: 320 - graphic.trigger.x, y: 100 - graphic.trigger.y },
        graphic,
    );
    trap.animating = false;
    const owner = game.objects.length;
    game.objects.push(trap);
    game.interactions.rectangle(trap.trigger, Trigger.TRAP, owner);
    const lemming = new Lemming(0, 320, 100);
    game.interact(lemming);
    assert.equal(lemming.alive, false);
    assert.equal(events.at(-1)[1], graphic.soundId);
    const count = events.length;
    const next = new Lemming(1, 320, 100);
    game.interact(next);
    assert.equal(next.alive, true);
    assert.equal(events.length, count);
});
