import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { readGusConfiguration, readGusPatch } from "../src/engines/chronicles/audio/patch.mjs";
import { readHmiSong } from "../src/engines/chronicles/audio/hmi.mjs";
import { readEffectBank } from "../src/engines/chronicles/audio/effects.mjs";

const base = new URL("../assets/the-lemmings-chronicles/audio/", import.meta.url);
const read = (name) => readFile(new URL(name.split("/").map(encodeURIComponent).join("/"), base));

test("all GUS patches retain original waveform count and signedness", async () => {
    const names = (await readdir(new URL("gravis/", base))).filter((name) => name.endsWith(".pat"));
    assert.equal(names.length, 92);
    let waveforms = 0;
    for (const name of names) {
        const bytes = await read(`gravis/${name}`);
        const patch = readGusPatch(bytes, name);
        const samples = patch.instruments.flatMap((instrument) =>
            instrument.layers.flatMap((layer) => layer.samples),
        );
        waveforms += samples.length;
        for (const sample of samples) {
            assert.ok(sample.sampleRate > 0);
            assert.ok(sample.rootFrequency > 0);
            assert.ok(
                sample.pcm.every((value) => Number.isFinite(value) && value >= -1 && value < 1),
            );
        }
        assert.throws(() => readGusPatch(bytes.subarray(0, 100), name), /truncated/);
    }
    assert.equal(waveforms, 93);
    const drum = readGusPatch(await read("gravis/bd1.pat")).instruments[0].layers[0].samples[0];
    assert.equal(drum.name, "bd1");
    assert.equal(drum.sampleRate, 24000);
    assert.equal(drum.pcm.length, 16296);
    assert.equal(drum.pcm[0], (drum.raw[0] - 128) / 128);
});

test("all nine HMIMIDIR songs retain events, routing and proprietary controllers", async () => {
    const eventCounts = [16074, 12831, 14282, 1713, 3229, 7027, 9856, 3836, 2023];
    const endTicks = [54257, 28058, 29626, 57989, 26070, 43707, 43317, 13142, 20375];
    for (let id = 2; id <= 10; id++) {
        const name = `gravis/tune${String(id).padStart(3, "0")}.hmi`;
        const bytes = await read(name);
        const song = readHmiSong(bytes, name);
        const events = song.tracks.flatMap((track) => track.events);
        assert.equal(events.length, eventCounts[id - 2]);
        assert.equal(song.endTick, endTicks[id - 2]);
        assert.ok(
            events.some(
                (event) =>
                    event.status >>> 4 === 11 && event.data[0] === 109 && event.data[1] === 128,
            ),
        );
        for (const track of song.tracks) {
            assert.equal(track.events.at(-1).type, 47);
            for (let index = 1; index < track.events.length; index++)
                assert.ok(track.events[index].tick >= track.events[index - 1].tick);
        }
        assert.throws(() => readHmiSong(bytes.subarray(0, 400), name), /truncated/);
    }
});

test("all explicit song instruments resolve to the original patches", async () => {
    const patches = new Set(await readdir(new URL("gravis/", base)));
    let references = 0;
    for (let id = 2; id <= 10; id++) {
        const name = `gravis/tune${String(id).padStart(3, "0")}.ini`;
        const configuration = readGusConfiguration((await read(name)).toString());
        for (const entry of [
            ...configuration.melodic.values(),
            ...configuration.percussion.values(),
        ]) {
            assert.ok(entry.patch && patches.has(entry.patch), `${name}: ${entry.patch}`);
            references++;
        }
    }
    assert.equal(references, 118);
});

test("effect playback retains the original RAW bounds and index-length trim", async () => {
    const index = await read("sfx001.ind"),
        raw = await read("sfx001.raw");
    const effects = readEffectBank(index, raw);
    assert.equal(effects.length, 40);
    assert.equal(effects[0].pcm.length, 8176);
    assert.equal(effects[0].sampleRate, 16000);
    assert.equal(effects.at(-1).offset, 419652);
    assert.equal(effects.at(-1).pcm.length, 7184);
    assert.equal(raw.length - effects.at(-1).offset - effects.at(-1).pcm.length, 24);
    assert.throws(() => readEffectBank(index, raw.subarray(0, raw.length - 25)), /truncated/);
});

test("level music selection matches the original caller for all 97 shipped levels", async () => {
    const { chroniclesLevelMusic } = await import("../src/engines/chronicles/audio/music.mjs");
    const reference = JSON.parse(
        await readFile(new URL("fixtures/chronicles-level-music.json", import.meta.url)),
    );
    assert.equal(reference.cases.length, 97);
    for (const [level, style, expected] of reference.cases)
        assert.equal(chroniclesLevelMusic(level, style), expected);
});

test("digital effects retain the unsigned PCM amplitude of the selected HMI mixer", async () => {
    const reference = JSON.parse(
        await readFile(new URL("fixtures/chronicles-hmi-effects.json", import.meta.url)),
    );
    const { ChroniclesAudioPlayer } = await import("../src/engines/chronicles/audio/player.mjs");
    const raw = Uint8Array.from({ length: 356 }, (_, i) => i & 255);
    const index = new Uint8Array(4);
    new DataView(index.buffer).setUint32(0, raw.length, true);
    const [sample] = readEffectBank(index, raw);
    const player = new ChroniclesAudioPlayer(sample.sampleRate);
    player.command({ type: "effect", sample });
    const left = new Float32Array(256),
        right = new Float32Array(256);
    player.render(left, right);
    const output = Array.from(left, (value) => value * 128 + 128);
    assert.deepEqual(left, right);
    const original = reference.cases.find(
        ({ volume, master }) => volume === 0x3fff && master === 0x7fff,
    );
    assert.deepEqual(output, original.pcm);
});
