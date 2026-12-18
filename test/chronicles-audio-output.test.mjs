import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesAudio } from "../src/engines/chronicles/audio.mjs";
import { chroniclesMusicSelection } from "../src/engines/chronicles/audio/music.mjs";

const base = new URL("../assets/the-lemmings-chronicles/", import.meta.url);
const repository = {
    read: (name) => readFile(new URL(name.split("/").map(encodeURIComponent).join("/"), base)),
    url: (name) => new URL(name, base),
};
class FakeMedia {
    constructor() {
        this.plays = this.pauses = 0;
        this.ended = false;
        this.currentTime = 0;
    }
    play() {
        this.plays++;
        return Promise.resolve();
    }
    pause() {
        this.pauses++;
    }
    removeAttribute(name) {
        delete this[name];
    }
    load() {
        this.unloaded = true;
    }
}
class FakeContext {
    constructor() {
        this.sampleRate = 48000;
        this.destination = {};
        this.resumes = this.suspends = 0;
    }
    resume() {
        this.resumes++;
        return Promise.resolve();
    }
    suspend() {
        this.suspends++;
        return Promise.resolve();
    }
    close() {
        this.closed = true;
        return Promise.resolve();
    }
    createScriptProcessor() {
        return {
            connect() {
                this.connected = true;
            },
            disconnect() {
                this.connected = false;
            },
        };
    }
}

async function audio(options = {}) {
    const output = new ChroniclesAudio({ Context: FakeContext, Media: FakeMedia, ...options });
    await output.load(repository);
    return output;
}

test("CD selection retains forced GUS cues for results, intro and completion movies", () => {
    for (let id = 2; id <= 9; id++) {
        assert.deepEqual(chroniclesMusicSelection(id), { source: "cd", track: id });
        assert.deepEqual(chroniclesMusicSelection(id, "gus"), { source: "gus", song: id });
        assert.deepEqual(chroniclesMusicSelection(100 + id), { source: "gus", song: id });
    }
    assert.deepEqual(chroniclesMusicSelection(110), { source: "gus", song: 10 });
    assert.equal(chroniclesMusicSelection(-1), null);
});

test("CD gesture, mute and completion polling retain playback state", async () => {
    const output = await audio({ musicVolume: 0.75, effectsVolume: 0.5 });
    try {
        output.music(9);
        assert.equal(output.media.plays, 0);
        assert.ok(output.media.src.endsWith("/cd-audio/track09.opus"));
        assert.equal(output.media.volume, 0.75);
        output.unlock();
        await output.pending;
        assert.equal(output.media.plays, 1);
        assert.equal(output.context.resumes, 1);
        assert.equal(output.player.effectsVolume, 0.5);
        output.configure({ music: false, effects: true });
        assert.equal(output.player.musicEnabled, false);
        output.media.currentTime = 42;
        output.configure({ music: true, effects: true });
        assert.equal(output.media.plays, 2);
        assert.equal(output.media.currentTime, 42);
        output.update();
        output.media.ended = true;
        for (let i = 0; i < 40; i++) output.update();
        assert.equal(output.media.plays, 2);
        output.update();
        assert.equal(output.media.plays, 3);
        assert.equal(output.media.currentTime, 0);
        output.visibility(true);
        output.visibility(false);
        assert.equal(output.context.suspends, 1);
        assert.equal(output.media.plays, 4);
        output.music(109);
        assert.equal(output.player.bank, output.banks.get(9));
        assert.ok(output.player.synth);
        assert.equal(output.media.plays, 4);
    } finally {
        output.destroy();
    }
    assert.equal(output.node.connected, false);
    assert.equal(output.media.unloaded, true);
    assert.equal(output.context.closed, true);
});

test("PCM output takes the last valid queued effect and stops the previous voice", async () => {
    const output = await audio();
    try {
        output.effect(6);
        output.effect(20);
        output.effect(-1);
        output.update();
        output.unlock();
        await output.pending;
        assert.equal(output.player.effect.id, 20);
        output.effect(24);
        output.update();
        assert.equal(output.player.effect.id, 24);
        assert.equal(output.player.effectPosition, 0);
        output.configure({ effects: false, music: false });
        output.effect(6);
        output.update();
        assert.equal(output.player.effect.id, 24);
        output.stopMusic();
        assert.equal(output.player.sequencer, null);
        assert.equal(output.player.effect.id, 24);
    } finally {
        output.destroy();
    }
    assert.equal(output.player.effect, null);
});

test("worklet creation uses the latest song and settings", async () => {
    let finishModule;
    class Context extends FakeContext {
        constructor() {
            super();
            this.audioWorklet = {
                addModule: () => new Promise((resolve) => (finishModule = resolve)),
            };
        }
    }
    class Node {
        constructor(context, name, options) {
            this.name = name;
            this.options = options;
            this.messages = [];
            this.port = { postMessage: (message) => this.messages.push(message) };
        }
        connect() {
            this.connected = true;
        }
        disconnect() {
            this.connected = false;
        }
    }
    const output = await audio({ Context, Node });
    try {
        output.music(109);
        output.unlock();
        output.music(103);
        output.configure({ music: false, effects: true });
        finishModule();
        await output.pending;
        assert.equal(output.node.name, "chronicles-gus");
        assert.deepEqual(
            output.node.messages.map(({ type }) => type),
            ["settings", "music"],
        );
        assert.equal(output.node.messages[0].music, false);
        assert.equal(output.node.messages[1].bank, output.banks.get(3));
        assert.equal(output.node.connected, true);
    } finally {
        output.destroy();
    }
    const destroyed = await audio({ Context, Node });
    destroyed.unlock();
    destroyed.destroy();
    finishModule();
    await destroyed.pending;
    assert.equal(destroyed.node, undefined);
});

test("unsupported output and browser autoplay restrictions do not interrupt the game", async () => {
    const errors = [];
    class RestrictedMedia extends FakeMedia {
        play() {
            return Promise.reject(new DOMException("Gesture required", "NotAllowedError"));
        }
    }
    const output = await audio({
        Context: null,
        Media: RestrictedMedia,
        onError: (e) => errors.push(e),
    });
    output.music(9);
    output.unlock();
    await Promise.resolve();
    assert.deepEqual(errors, []);
    assert.equal(output.context, undefined);
    output.media.onerror();
    assert.equal(errors.length, 1);
    output.destroy();
    assert.throws(() => new ChroniclesAudio({ musicVolume: 2 }), /volumes/);
    assert.throws(() => new ChroniclesAudio({ musicSource: "midi" }), /source/);
});

test("a movie stall pauses GUS synthesis without restarting the song", async () => {
    const output = await audio();
    try {
        output.music(110);
        output.unlock();
        await output.pending;
        const { player } = output;
        const left = new Float32Array(4096);
        const right = new Float32Array(4096);
        player.render(left, right);
        const { frame, sequencer, nextTick } = player;
        output.setBuffering(true);
        left.fill(1);
        player.render(left, right);
        assert.equal(player.frame, frame);
        assert.equal(player.nextTick, nextTick);
        assert.ok(left.every((sample) => sample === 0));
        output.setBuffering(false);
        player.render(left, right);
        assert.equal(player.sequencer, sequencer);
        assert.equal(player.frame, frame + left.length);
    } finally {
        output.destroy();
    }
});

test("GUS follows CD tempos for levels and the menu, keeping forced cues at DOS speed", async () => {
    const output = await audio({ musicSource: "gus" });
    try {
        output.unlock();
        await output.pending;
        const { player } = output;
        const rates = [143.87, 141.82, 143.73, 140.56, 139.88, 140.38, 140.49, 124.19];
        for (const [index, rate] of rates.entries()) {
            output.music(index + 2);
            assert.ok(Math.abs(player.sampleRate / player.framesPerTick - rate) < 0.02);
        }
        for (const cue of [103, 104, 106, 107, 109, 110]) {
            output.music(cue);
            assert.equal(player.framesPerTick, player.sampleRate / 120);
        }
    } finally {
        output.destroy();
    }
});

test("Egyptian level 2 repeats the same drum sample at the CD or DOS interval", async () => {
    for (const matchCdTempo of [true, false]) {
        const output = await audio({ musicSource: "gus", matchCdTempo });
        try {
            output.music(7);
            output.unlock();
            await output.pending;
            const { player } = output;
            const rate = player.sampleRate;
            const left = new Float32Array(5 * rate);
            player.render(left, new Float32Array(left.length));

            // Tick 434 retriggers E1LOOP. Locate both attacks in the mixed audio.
            const first = left.findIndex((sample) => Math.abs(sample) > 0.1);
            const second = left.findIndex(
                (sample, index) => index > 3.09 * rate && Math.abs(sample) > 0.1,
            );
            const interval = (second - first) / rate;
            assert.ok(first >= 0);
            assert.ok(Math.abs(interval - (matchCdTempo ? 3.092 : 3.617)) < 0.002);
            assert.deepEqual(
                left.subarray(first, first + rate),
                left.subarray(second, second + rate),
            );
        } finally {
            output.destroy();
        }
    }
});
