import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { readIntroSamples, SoundBlasterIntro } from "../src/engines/tribes/audio/intro.mjs";
import { TribesAudioPlayer } from "../src/engines/tribes/audio/player.mjs";

const bank = new Uint8Array(
    await readFile(new URL("../assets/lemmings-2/music/sblast.voc", import.meta.url)),
);
const reference = JSON.parse(
    await readFile(new URL("./fixtures/tribes-intro-audio.json", import.meta.url)),
);
const samples = readIntroSamples(bank);
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const render = (player, length) => {
    const output = [new Float32Array(length), new Float32Array(length)];
    player.render(...output);
    return output;
};

test("all 25 intro samples match the original DOS driver DMA lengths, pitches and PCM", () => {
    assert.equal(hash(bank), reference.bankSha256);
    assert.equal(samples.length, 25);
    for (const [index, sample] of samples.entries()) {
        const expected = reference.samples[index];
        assert.deepEqual(
            {
                id: sample.id,
                length: sample.pcm.length,
                timeConstant: sample.timeConstant,
                sha256: hash(sample.pcm),
            },
            {
                id: expected.id,
                length: expected.length,
                timeConstant: expected.timeConstant,
                sha256: expected.sha256,
            },
        );
        assert.equal(expected.repeats, 1);
    }
});

test("every intro cue plays once in mono at its DSP rate, independent of music gain", () => {
    for (const sampleRate of [44100, 48000]) {
        const player = new TribesAudioPlayer({}, [], sampleRate, {
            introSamples: samples,
            musicVolume: 0,
        });
        for (const sample of samples) {
            player.command({ type: "intro-effect", id: sample.id });
            const increment = 1_000_000 / (256 - sample.timeConstant) / sampleRate;
            const length = Math.ceil(sample.pcm.length / increment);
            const [left, right] = render(player, length + 4);
            assert.deepEqual(left, right, `Mono cue ${sample.id}`);
            let position = 0;
            for (let frame = 0; frame < length; frame++, position += increment)
                assert.equal(
                    left[frame],
                    Math.fround((sample.pcm[Math.floor(position)] - 128) / 128),
                    `Cue ${sample.id}, frame ${frame}`,
                );
            assert.ok(left.some((value) => Math.abs(value) > 0.01));
            assert.ok(left.every((value) => Number.isFinite(value) && Math.abs(value) <= 1));
            assert.deepEqual([...left.subarray(length)], [0, 0, 0, 0]);
            assert.equal(player.intro.active, null);
        }
    }
});

test("valid cues immediately replace the single voice; cue 79 leaves it running", () => {
    const intro = new SoundBlasterIntro(samples, 48000);
    intro.play(58);
    for (let frame = 0; frame < 100; frame++) intro.sample();
    const position = intro.position;
    intro.play(79);
    intro.play(-1);
    assert.equal(intro.active.id, 58);
    assert.equal(intro.position, position);
    intro.play(54);
    assert.equal(intro.active.id, 54);
    assert.equal(intro.position, 0);
    assert.equal(intro.sample(), (samples[0].pcm[0] - 128) / 128);
});

test("intro PCM respects effects gain, mute, silence and audio buffer boundaries", () => {
    const make = (effectsVolume) =>
        new TribesAudioPlayer({}, [], 48000, { introSamples: samples, effectsVolume });
    const full = make(1),
        half = make(0.5),
        muted = make(0);
    for (const player of [full, half, muted]) player.command({ type: "intro-effect", id: 58 });
    const whole = render(full, 2000)[0];
    const split = new Float32Array(2000);
    for (let offset = 0; offset < split.length; offset += 127) {
        const length = Math.min(127, split.length - offset);
        split.set(render(half, length)[0], offset);
    }
    assert.deepEqual(
        split,
        whole.map((value) => value * 0.5),
    );
    assert.ok(render(muted, 2000)[0].every((value) => value === 0));
    half.command({ type: "settings", music: true, effects: false });
    half.command({ type: "intro-effect", id: 55 });
    assert.equal(half.intro.active, null);
    assert.ok(render(half, 2000)[0].every((value) => value === 0));
    full.command({ type: "silence" });
    assert.ok(render(full, 2000)[0].every((value) => value === 0));
});

test("intro bank reads respect typed-array bounds and reject corrupt VOC data", () => {
    const padded = new Uint8Array(bank.length + 100);
    padded.set(bank, 50);
    assert.equal(readIntroSamples(padded.subarray(50, -50)).length, 25);
    assert.throws(() => readIntroSamples(bank.subarray(0, 100)), /Truncated/);
    assert.throws(() => readIntroSamples(bank.subarray(0, 500000)), /bounds/);
    const corrupt = bank.slice();
    const view = new DataView(corrupt.buffer);
    const start = 512 + view.getUint32(54 * 4, true);
    const block = start + view.getUint16(start + 20, true);
    corrupt[block + 5] = 1;
    assert.throws(() => readIntroSamples(corrupt), /uncompressed/);
    corrupt[block + 5] = 0;
    view.setUint16(start + 20, 65535, true);
    assert.throws(() => readIntroSamples(corrupt), /header/);
    corrupt[start] = 0;
    assert.throws(() => readIntroSamples(corrupt), /Creative Voice/);
});

test("the AudioWorklet receives intro samples and renders mono PCM through its message port", async (t) => {
    let Processor;
    const globals = {
        AudioWorkletProcessor: class {
            constructor() {
                this.port = {};
            }
        },
        sampleRate: 48000,
        registerProcessor: (_name, value) => (Processor = value),
    };
    for (const [key, value] of Object.entries(globals)) {
        const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
        Object.defineProperty(globalThis, key, { value, configurable: true });
        t.after(() => {
            if (descriptor) Object.defineProperty(globalThis, key, descriptor);
            else delete globalThis[key];
        });
    }
    await import("../src/engines/tribes/audio/worklet.mjs");
    const processor = new Processor({
        processorOptions: { songs: {}, samples: [], introSamples: samples, effectsVolume: 0.5 },
    });
    processor.port.onmessage({ data: { type: "intro-effect", id: 58 } });
    const output = [new Float32Array(128), new Float32Array(128)];
    assert.equal(processor.process([], [output]), true);
    assert.deepEqual(output[0], output[1]);
    assert.ok(output[0].some((value) => Math.abs(value) > 0.001));
    assert.ok(output[0].every((value) => Math.abs(value) <= 0.5));
    processor.port.onmessage({ data: { type: "silence" } });
    processor.process([], [output]);
    assert.ok(output[0].every((value) => value === 0));
});
