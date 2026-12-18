import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
    ChroniclesGusSynth,
    GusSampleVoice,
    gusNoteFrequency,
} from "../src/engines/chronicles/audio/synth.mjs";
import { ChroniclesAudioResources } from "../src/engines/chronicles/audio/resources.mjs";
import { ChroniclesAudioPlayer } from "../src/engines/chronicles/audio/player.mjs";
import { HMI_TICK_RATE } from "../src/engines/chronicles/audio/sequencer.mjs";

const root = new URL("../assets/the-lemmings-chronicles/", import.meta.url);
const repository = {
    read: (name) => readFile(new URL(name.split("/").map(encodeURIComponent).join("/"), root)),
};
const resources = new ChroniclesAudioResources(repository);

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-gus-voices.json", import.meta.url)),
);

test("GUS note setup and release match 480 original driver calls", async () => {
    const patches = new Map();
    for (const entry of reference.cases) {
        if (!patches.has(entry.patch))
            patches.set(entry.patch, await resources.loadPatch(`${entry.patch}.pat`));
        const sample = patches.get(entry.patch).instruments[0].layers[0].samples[0];
        const frequency = gusNoteFrequency(entry.note, sample);
        const active = frequency >= sample.lowFrequency && frequency <= sample.highFrequency;
        assert.equal(active, entry.result.active);
        if (!active) continue;
        const voice = new GusSampleVoice(
            sample,
            entry.note,
            entry.velocity,
            {
                volume: entry.volume,
                bend: 8192,
                bendRange: 2,
            },
            48000,
        );
        assert.deepEqual(
            {
                frequency: voice.frequencyIncrement,
                volume: voice.volume,
                phase: voice.envelopePhase,
                target: voice.target / 16,
                pan: sample.balance,
                rate: sample.envelopeRates[voice.envelopePhase],
            },
            Object.fromEntries(
                Object.entries(entry.result).filter(
                    ([key]) => !["active", "release"].includes(key),
                ),
            ),
            JSON.stringify(entry),
        );
        if (entry.result.release) {
            voice.release();
            assert.deepEqual(
                {
                    phase: voice.envelopePhase,
                    target: voice.target / 16,
                    rate: sample.envelopeRates[voice.envelopePhase],
                },
                entry.result.release,
                JSON.stringify(entry),
            );
        }
    }
});

test("real GUS instruments render on the audio clock independently of block size", async () => {
    const bank = await resources.loadSong(3);
    function render(block) {
        const player = new ChroniclesAudioPlayer(24000);
        player.command({ type: "music", bank });
        const output = new Float32Array(6 * 24000);
        const right = new Float32Array(block);
        for (let offset = 0; offset < output.length; offset += block) {
            const left = output.subarray(offset, Math.min(output.length, offset + block));
            player.render(left, right.subarray(0, left.length));
        }
        return output;
    }
    const output = render(128);
    assert.deepEqual(output, render(2048));
    assert.ok(output.some((value) => Math.abs(value) > 0.1));
    assert.ok(output.every(Number.isFinite));
});

test("Egyptian percussion repeats when note-on precedes the previous note-off", async () => {
    const bank = await resources.loadSong(7);
    const rate = 24000;
    const player = new ChroniclesAudioPlayer(rate);
    player.command({ type: "music", bank });

    // TUNE007 repeats E1LOOP on tick 434, after its PCM has already ended.
    const framesPerTick = rate / HMI_TICK_RATE;
    const repeat = 434 * framesPerTick;
    const left = new Float32Array(repeat + rate);
    player.render(left, new Float32Array(left.length));
    const first = left.subarray(0, rate);
    assert.ok(first.some((sample) => Math.abs(sample) > 0.1));
    assert.ok(first.every((sample, index) => left[repeat + index] === sample));
});

test("GUS release finishes the envelope then plays the original sample tail", async () => {
    const sample = structuredClone(
        (await resources.loadPatch("i_hrnlng.pat")).instruments[0].layers[0].samples[0],
    );
    // Keep a short known tail and accelerate the envelope to test the phase-six decision.
    sample.pcm = new Float32Array(100).fill(0.5);
    sample.loopStart = 20;
    sample.loopEnd = 40;
    sample.envelopeRates.fill(63);
    const voice = new GusSampleVoice(
        sample,
        60,
        127,
        { volume: 125, bend: 8192, bendRange: 2 },
        48000,
    );
    voice.position = 30;
    voice.release();
    for (let tick = 0; tick < 1000 && !voice.envelopeComplete; tick++) voice.advanceEnvelope();
    assert.equal(voice.envelopeComplete, true);
    assert.equal(voice.looping, false);
    assert.equal(voice.active, true);
    while (voice.active) voice.next();
    assert.ok(voice.position >= sample.pcm.length);
});

test("GUS voice allocation prefers released notes and matches note-off groups", async () => {
    const bank = await resources.loadSong(9);
    const synth = new ChroniclesGusSynth(bank, 48000);
    synth.message(192, [13]);
    for (let i = 0; i < 30; i++) synth.message(144, [60, 100]);
    assert.deepEqual(
        synth.voices.map(({ number }) => number),
        Array.from({ length: 30 }, (_, i) => i + 2),
    );
    synth.voices.find(({ number }) => number === 12).release();
    synth.message(144, [62, 100]);
    assert.equal(synth.voices.at(-1).number, 12);
    synth.message(128, [60, 0]);
    assert.equal(synth.voices.find(({ number }) => number === 2).released, true);
    assert.equal(synth.voices.find(({ number }) => number === 3).released, false);
});

test("PCM effects replace the previous voice and remain independent of music mute", () => {
    const player = new ChroniclesAudioPlayer(32000, { effectsVolume: 0.5 });
    const left = new Float32Array(4),
        right = new Float32Array(4);
    player.command({
        type: "effect",
        sample: { sampleRate: 16000, pcm: new Float32Array([0.5, -0.5]) },
    });
    player.render(left, right);
    assert.deepEqual([...left], [0.25, 0.25, -0.25, -0.25]);
    assert.deepEqual(left, right);
    player.command({ type: "effect", sample: { sampleRate: 16000, pcm: new Float32Array([1]) } });
    player.command({ type: "settings", music: false, effects: false });
    player.command({ type: "effect", sample: { sampleRate: 16000, pcm: new Float32Array([-1]) } });
    player.render(left, right);
    assert.deepEqual([...left], [0.5, 0.5, 0, 0]);
});
