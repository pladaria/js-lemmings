import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { readMed, readEffectBank } from "../src/engines/tribes/audio/resources.mjs";
import { MedReplay } from "../src/engines/tribes/audio/med.mjs";
import { PaulaMixer } from "../src/engines/tribes/audio/mixer.mjs";
import { TribesAudioPlayer } from "../src/engines/tribes/audio/player.mjs";
import { TribesAudio } from "../src/engines/tribes/audio.mjs";
import { readIntroSamples } from "../src/engines/tribes/audio/intro.mjs";
import tables from "../src/games/lemmings-2/audio-data.generated.mjs";

const bytes = async (name) =>
    new Uint8Array(await readFile(new URL(`../assets/lemmings-2/audio/${name}`, import.meta.url)));
const fixtures = JSON.parse(
    await readFile(new URL("./fixtures/tribes-music.json", import.meta.url)),
);
const songs = Object.fromEntries(
    await Promise.all(
        fixtures.map(async ({ name }) => [name, readMed(await bytes(`${name}.med`))]),
    ),
);
const samples = (
    await Promise.all(
        [
            ["basic", 1],
            ["extended", 20],
            ["awards", 54],
        ].map(async ([name, id]) => readEffectBank(await bytes(`${name}.8svx`), id)),
    )
).flat();
const introSamples = readIntroSamples(
    new Uint8Array(
        await readFile(new URL("../assets/lemmings-2/music/sblast.voc", import.meta.url)),
    ),
);
const peak = (buffer) =>
    buffer.reduce((maximum, v) => {
        assert.ok(Number.isFinite(v));
        return Math.max(maximum, Math.abs(v));
    }, 0);

function render(player, count = 24000) {
    const left = new Float32Array(count),
        right = new Float32Array(count);
    player.render(left, right);
    return [left, right];
}

test("MED playback matches 560,000 original Amiga tick records across all fourteen songs", () => {
    for (const fixture of fixtures) {
        const voices = Array.from({ length: 4 }, () => ({ period: 0, volume: 0 }));
        const output = {
            stop() {},
            commit() {},
            prepare(index, sample) {
                Object.assign(voices[index], sample);
            },
            period(index, value) {
                voices[index].period = value;
            },
            volume(index, value) {
                voices[index].volume = value;
            },
        };
        const med = new MedReplay(songs[fixture.name], output),
            hash = createHash("sha256");
        for (let tick = 0; tick < fixture.ticks; tick++) {
            med.tick();
            const state = [med.order, med.row, med.block, med.counter, med.timerPeriod];
            med.channels.forEach((v, index) =>
                state.push(
                    v.note,
                    v.instrument,
                    v.volume,
                    v.period,
                    v.command,
                    v.parameter,
                    v.target,
                    v.slide,
                    voices[index].period,
                    voices[index].volume,
                ),
            );
            hash.update(JSON.stringify(state) + "\n");
            const expected = fixture.samples.find((sample) => sample.tick === tick);
            if (expected) assert.deepEqual(state, expected.state, `${fixture.name}: ${tick}`);
        }
        assert.equal(hash.digest("hex"), fixture.sha256, fixture.name);
    }
});

test("every music module and all 54 effects render finite, bounded original PCM", () => {
    assert.equal(samples.length, 54);
    for (const name of Object.keys(songs)) {
        const player = new TribesAudioPlayer(songs, samples, 48000);
        player.command({ type: "music", id: name });
        const output = render(player);
        for (const side of output) {
            assert.ok(peak(side) > 0.001, name);
            assert.ok(peak(side) <= 1, name);
        }
    }
    for (const { id } of samples) {
        const player = new TribesAudioPlayer(songs, samples, 48000);
        player.command({ type: "effect", id });
        const [left, right] = render(player);
        assert.ok(peak(left) > 0.001, `Effect ${id}`);
        assert.ok(peak(left) <= 0.5, `Effect ${id}`);
        assert.equal(peak(right), 0, "Channel 3 is on the left");
    }
});

test("pending effects replace channel 3 at the original rate and pitch", () => {
    const player = new TribesAudioPlayer(songs, samples, 48000);
    player.command({ type: "music", id: "beach" });
    render(player, 4000);
    player.command({ type: "effect", id: 1 });
    player.command({ type: "effect", id: 16 });
    assert.equal(player.mixer.voices[3].enabled, false);
    assert.equal(player.pendingEffect.id, 16);
    render(player, 500);
    assert.equal(player.activeEffect.id, 16);
    assert.equal(player.mixer.voices[3].owner, "effects");
    assert.equal(player.mixer.voices[3].period, tables.effectPeriods[tables.effectNotes[16] - 1]);
    assert.equal(player.mixer.voices[3].volume, 63);
    player.command({ type: "silence" });
    assert.ok(render(player, 2048).every((side) => peak(side) === 0));
});

test("effects match original sample, pitch, volume and silent repeat", async () => {
    const records = JSON.parse(
        await readFile(new URL("./fixtures/tribes-audio-effects.json", import.meta.url)),
    );
    assert.equal(records.length, 54);
    for (const record of records) {
        const player = new TribesAudioPlayer(songs, samples, 48000);
        player.command({ type: "effect", id: record.id });
        player.effectTick();
        const voice = player.mixer.voices[3];
        assert.deepEqual(
            {
                id: player.activeEffect.id,
                period: voice.period,
                volume: voice.volume,
                length: voice.length,
                pointer: voice.offset,
            },
            {
                id: record.id,
                period: record.period,
                volume: record.volume,
                length: record.length,
                pointer: record.pointer,
            },
        );
        player.effectTick();
        assert.equal(voice.loopLength, record.repeatLength);
        assert.equal(record.repeatSilent, true);
        assert.ok(voice.loopPcm.every((value) => value === 0));
    }
});

test("PCM rendering and MED clocks are independent of audio buffer boundaries", () => {
    const a = new TribesAudioPlayer(songs, samples, 44100);
    const b = new TribesAudioPlayer(songs, samples, 44100);
    a.command({ type: "music", id: "classic" });
    b.command({ type: "music", id: "classic" });
    const whole = render(a, 44100),
        split = [new Float32Array(44100), new Float32Array(44100)];
    for (let offset = 0; offset < 44100; offset += 127) {
        const count = Math.min(127, 44100 - offset);
        const block = render(b, count);
        block.forEach((side, index) => split[index].set(side, offset));
    }
    assert.deepEqual(split, whole);
});

test("music/effects settings and volume gains apply independently without changing tempo", () => {
    const muted = new TribesAudioPlayer(songs, samples, 48000, { musicVolume: 0 });
    muted.command({ type: "music", id: "beach" });
    assert.equal(peak(render(muted)[0]), 0);
    assert.ok(muted.med.counter > 0 || muted.med.row > 1);
    muted.command({ type: "settings", music: false, effects: true });
    muted.command({ type: "effect", id: 12 });
    assert.ok(peak(render(muted)[0]) > 0.001);
    muted.command({ type: "silence" });
    muted.command({ type: "settings", music: false, effects: false });
    muted.command({ type: "effect", id: 12 });
    assert.equal(peak(render(muted)[0]), 0);
    const quiet = new TribesAudioPlayer(songs, samples, 48000, { effectsVolume: 0 });
    quiet.command({ type: "effect", id: 12 });
    assert.equal(peak(render(quiet)[0]), 0);
});

test("Paula restarts loops and shares period/volume writes on the currently sounding voice", () => {
    const mixer = new PaulaMixer(48000, { musicVolume: 1, effectsVolume: 1 });
    const pcm = Int8Array.from([127, 127, 127, 127]);
    mixer.prepare(3, {
        pcm,
        length: 4,
        period: 302,
        volume: 63,
        loopStart: 2,
        loopLength: 2,
        owner: "music",
    });
    mixer.commit();
    const left = new Float32Array(480),
        right = new Float32Array(480);
    for (let i = 0; i < 480; i++) mixer.sample(left, right, i);
    assert.ok(mixer.voices[3].looping);
    assert.ok(peak(left) > 0.4);
    assert.equal(peak(right), 0);
    mixer.period(3, 428);
    mixer.volume(3, 0);
    for (let i = 0; i < 480; i++) mixer.sample(left, right, i);
    assert.ok(Math.abs(left.at(-1)) < 1e-10);
});

test("audio readers reject bad pointers, truncated data and compressed samples", async () => {
    const bad = await bytes("beach.med");
    bad.fill(255, 8, 12);
    assert.throws(() => readMed(bad), /Truncated/);
    assert.throws(() => readEffectBank(new Uint8Array(8), 1));
    const compressed = await bytes("basic.8svx");
    const at = Buffer.from(compressed).indexOf("VHDR") + 8;
    compressed[at + 15] = 1;
    assert.throws(() => readEffectBank(compressed, 1), /uncompressed/);
    const classic = songs.classic.instruments[12];
    assert.equal(classic.loopStart + classic.loopLength, classic.length + 2);
    assert.equal(classic.pcm.at(-1), 0, "Original Classic loop overrun has a bounded guard word");
});

function browserAudio(worklet) {
    const sent = [],
        events = [];
    class Context {
        constructor() {
            this.sampleRate = 48000;
            this.destination = {};
        }
        resume() {
            events.push("resume");
            return Promise.resolve();
        }
        suspend() {
            events.push("suspend");
            return Promise.resolve();
        }
        close() {
            events.push("close");
            return Promise.resolve();
        }
        createScriptProcessor() {
            return { connect() {}, disconnect() {} };
        }
    }
    class Node {
        constructor(_context, _name, options) {
            this.options = options;
            this.port = { postMessage: (message) => sent.push(message) };
        }
        connect() {
            events.push("connect");
        }
        disconnect() {
            events.push("disconnect");
        }
    }
    if (worklet)
        Context.prototype.audioWorklet = {
            addModule: async () => {
                events.push("module");
            },
        };
    return { Context, Node, sent, events };
}

test("the worklet resumes in the gesture and restores music, settings and a pending click", async () => {
    const fake = browserAudio(true),
        audio = new TribesAudio(fake);
    audio.songs = songs;
    audio.samples = samples;
    audio.introSamples = introSamples;
    audio.configure({ music: true, effects: true });
    audio.playTune(0);
    audio.playEffect(52);
    audio.unlock();
    assert.equal(fake.events[0], "resume");
    await audio.pending;
    assert.equal(audio.node.options.outputChannelCount[0], 2);
    assert.deepEqual(audio.node.options.processorOptions.introSamples, introSamples);
    assert.ok(fake.sent.some((m) => m.type === "music" && m.id === "beach"));
    assert.ok(fake.sent.some((m) => m.type === "effect" && m.id === 52));
    audio.setTribe(2);
    audio.playEffect(8);
    assert.equal(fake.sent.at(-1).id, 25);
    const count = fake.sent.length;
    audio.playIntroEffect(12);
    assert.equal(fake.sent.length, count);
    audio.playIntroEffect(58);
    assert.deepEqual(fake.sent.at(-1), { type: "intro-effect", id: 58 });
    audio.playIntroEffect(79);
    assert.equal(fake.sent.length, count + 1);
    audio.visibility(true);
    audio.visibility(false);
    audio.destroy();
    audio.destroy();
    assert.equal(fake.events.filter((v) => v === "close").length, 1);
});

test("local-IP HTTP playback uses the same native player without AudioWorklet", async () => {
    const fake = browserAudio(false),
        audio = new TribesAudio(fake);
    audio.songs = songs;
    audio.samples = samples;
    audio.introSamples = introSamples;
    audio.playTune("main");
    audio.unlock();
    await audio.pending;
    const left = new Float32Array(24000),
        right = new Float32Array(24000);
    audio.node.onaudioprocess({ outputBuffer: { getChannelData: (i) => (i ? right : left) } });
    assert.ok(peak(left) > 0.001);
    audio.silence();
    audio.node.onaudioprocess({ outputBuffer: { getChannelData: (i) => (i ? right : left) } });
    assert.equal(peak(left), 0);
    audio.playIntroEffect(58);
    audio.node.onaudioprocess({ outputBuffer: { getChannelData: (i) => (i ? right : left) } });
    assert.ok(peak(left) > 0.001);
    assert.deepEqual(left, right, "Sound Blaster intro remains mono in the fallback");
    audio.destroy();
    assert.throws(() => new TribesAudio({ musicVolume: 1.1 }), /between 0 and 1/);
});

test("worklet initialization retains the latest intro cue and silence cancels it", async () => {
    const fake = browserAudio(true),
        audio = new TribesAudio(fake);
    audio.songs = songs;
    audio.samples = samples;
    audio.introSamples = introSamples;
    audio.playIntroEffect(55);
    audio.playIntroEffect(58);
    audio.playIntroEffect(79);
    audio.unlock();
    await audio.pending;
    assert.deepEqual(
        fake.sent.filter((m) => m.type === "intro-effect"),
        [{ type: "intro-effect", id: 58 }],
    );
    audio.configure({ effects: false });
    const count = fake.sent.length;
    audio.playIntroEffect(58);
    assert.equal(fake.sent.length, count);
    audio.destroy();

    const canceled = new TribesAudio(browserAudio(true));
    canceled.songs = songs;
    canceled.samples = samples;
    canceled.playIntroEffect(58);
    canceled.silence();
    canceled.unlock();
    await canceled.pending;
    assert.equal(canceled.pendingEffect, undefined);
    canceled.destroy();
});
