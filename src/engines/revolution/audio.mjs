import { baseY } from "./actions.mjs";
import { COLUMNS } from "./resources/level.mjs";
import { cylinderPoint } from "./rendering/actors.mjs";
import { perspective, projectPoint, VIEW_DISTANCE, VIEW_HEIGHT } from "./rendering/camera.mjs";

// 00468c62 scales the original 640 x 480 projection by 0.3 before the
// perspective divide. Sound uses that intermediate X and Z even in widescreen.
const horizontalScale = (0.3 * perspective(640, 480)[0]) / 2;
const exclusive = new Set(["bubble", "speedpad", "antigrav", "teleport", "teleport2"]);

export function soundLevels(point, { column, height, distance }) {
    const angle = (column * 2 * Math.PI) / COLUMNS;
    const eye = height + (VIEW_HEIGHT * distance) / VIEW_DISTANCE;
    const { side, depth } = projectPoint(...point, angle, eye, distance);
    // 004375d0 gives the near half of the depth range full volume.
    const z = (depth * 0.3) / 640;
    const fraction = distance >= VIEW_DISTANCE ? (z - 0.15) / 0.07 : (z - 0.06) / 0.06;
    const volume = Math.max(0.5, Math.min(1, 1.5 - fraction));
    const pan = Math.max(-1, Math.min(1, (side * horizontalScale) / (80 * volume)));
    // DirectSound uses hundredths of a decibel. Panning reduces only the
    // opposite channel (00498297), independently of attenuation (004981da).
    const attenuation = Math.trunc((volume - 1) * 5000);
    const balance = Math.trunc(pan * 10000);
    return [
        10 ** ((attenuation - Math.max(0, balance)) / 2000),
        10 ** ((attenuation + Math.min(0, balance)) / 2000),
    ];
}

// 00498db8 reserves the first stream for the front end. Each level loops
// one random selection from the remaining twelve DirectSound buffers.
export function levelTrack(random = Math.random) {
    return 2 + Math.floor(random() * 12);
}

export class RevolutionAudio {
    constructor(url, signal, volumes) {
        this.url = url;
        this.signal = signal;
        this.effects = new Map();
        this.voices = new Set();
        this.stage = null;
        if (!globalThis.AudioContext) return;
        this.context = new AudioContext();
        this.music = this.context.createGain();
        this.sfx = this.context.createGain();
        this.music.connect(this.context.destination);
        this.sfx.connect(this.context.destination);
        this.setVolumes(volumes);
        this.preload("ting");
    }
    setVolumes({ music, effects }) {
        if (!this.context) return;
        this.music.gain.value = music;
        this.sfx.gain.value = effects;
    }
    unlock() {
        if (this.context?.state === "suspended") this.context.resume().catch(console.warn);
    }
    async load(path, signal) {
        try {
            const response = await fetch(new URL(path, this.url), { signal });
            if (!response.ok) throw new Error("Cannot load " + path);
            return await this.context.decodeAudioData(await response.arrayBuffer());
        } catch (error) {
            if (!signal.aborted) console.warn("Revolution audio", path, error);
            return null;
        }
    }
    play(buffer, output, loop) {
        const source = this.context.createBufferSource();
        source.buffer = buffer;
        source.loop = loop;
        source.connect(output);
        source.start();
        return source;
    }
    pauseMusic(paused) {
        this.paused = paused;
        this.source?.stop();
        this.source = null;
        if (!paused && this.buffer) this.source = this.play(this.buffer, this.music, true);
    }
    async track(number, paused = false) {
        if (!this.context) return;
        if (this.number === number) {
            if (this.paused !== paused) this.pauseMusic(paused);
            return;
        }
        this.buffer = null;
        this.paused = paused;
        this.number = number;
        this.pending?.abort();
        this.source?.stop();
        this.source = null;
        if (!number) return;
        this.pending = new AbortController();
        const { signal } = this.pending;
        const name = "music/lemming" + String(number).padStart(2, "0") + ".opus";
        const buffer = await this.load(name, signal);
        if (buffer && !signal.aborted) {
            this.buffer = buffer;
            if (!this.paused) this.source = this.play(buffer, this.music, true);
        }
    }
    preload(name) {
        if (!this.context) return;
        if (!this.effects.has(name))
            this.effects.set(name, this.load("sounds/" + name + ".opus", this.signal));
        return this.effects.get(name);
    }
    setStage(vertices, camera) {
        for (const voice of this.voices) {
            if (voice.emitter) {
                voice.source?.stop();
                this.voices.delete(voice);
            }
        }
        this.stage = camera ? { vertices, camera } : null;
    }
    effect(name, emitter = null) {
        if (!this.context || this.signal.aborted) return false;
        const matching = [...this.voices].filter((voice) => voice.name === name);
        if (exclusive.has(name) && matching.length) return false;
        // 00497f0f cycles through five DirectSound buffers per sample.
        if (matching.length >= 5) {
            matching[0].source?.stop();
            this.voices.delete(matching[0]);
        }
        const voice = { name, emitter };
        this.voices.add(voice);
        this.playEffect(voice);
        return true;
    }
    async playEffect(voice) {
        const buffer = await this.preload(voice.name);
        if (!this.voices.has(voice)) return;
        if (!buffer || this.signal.aborted || this.context.state !== "running") {
            this.voices.delete(voice);
            return;
        }
        const source = this.context.createBufferSource();
        voice.source = source;
        source.buffer = buffer;
        if (voice.emitter && this.stage) {
            const stereo = this.context.createChannelMerger(2);
            stereo.connect(this.sfx);
            voice.channels = [0, 1].map((i) => {
                const channel = this.context.createGain();
                source.connect(channel);
                channel.connect(stereo, 0, i);
                return channel.gain;
            });
            this.position(voice);
        } else source.connect(this.sfx);
        source.onended = () => this.voices.delete(voice);
        source.start();
    }
    position({ emitter, channels }) {
        const { vertices, camera } = this.stage;
        const { x, depth } = emitter;
        const point = cylinderPoint(vertices, x, baseY(emitter), depth);
        const levels = soundLevels(point, camera);
        for (let i = 0; i < 2; i++) channels[i].value = levels[i];
    }
    updatePositions(camera) {
        this.stage.camera = camera;
        for (const voice of this.voices) {
            if (voice.channels) this.position(voice);
        }
    }
    destroy() {
        this.voices.clear();
        this.pending?.abort();
        this.source?.stop();
        this.context?.close();
    }
}
