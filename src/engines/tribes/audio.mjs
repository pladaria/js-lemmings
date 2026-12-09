import { readMed, readEffectBank } from "./audio/resources.mjs";
import { TribesAudioPlayer } from "./audio/player.mjs";
import { readIntroSamples } from "./audio/intro.mjs";

const TRIBES = [
    "classic",
    "beach",
    "cavelem",
    "circus",
    "egyptian",
    "highland",
    "medieval",
    "outdoor",
    "polar",
    "shadow",
    "space",
    "sports",
];
// The DOS driver orders its first four music cues differently from the style IDs.
const TUNES = ["beach", "cavelem", "circus", "classic", ...TRIBES.slice(4)];

/** Browser boundary for Amiga level/menu audio and the DOS Sound Blaster intro. */
export class TribesAudio {
    constructor({
        Context = globalThis.AudioContext ?? globalThis.webkitAudioContext,
        Node = globalThis.AudioWorkletNode,
        musicVolume = 0.75,
        effectsVolume = 1,
        onError = (error) => console.error("Unable to play Tribes audio:", error),
    } = {}) {
        if (![musicVolume, effectsVolume].every((v) => Number.isFinite(v) && v >= 0 && v <= 1))
            throw new RangeError("Audio volumes must be between 0 and 1");
        Object.assign(this, { Context, Node, musicVolume, effectsVolume, onError });
        this.settings = { music: true, effects: true };
        this.track = null;
        this.disposed = false;
    }
    async load(repository) {
        const songs = await Promise.all(
            [...TRIBES, "main", "ending"].map(async (name) => [
                name,
                readMed(await repository.read(`audio/${name}.med`)),
            ]),
        );
        const banks = await Promise.all(
            [
                ["basic", 1],
                ["extended", 20],
                ["awards", 54],
            ].map(async ([name, id]) =>
                readEffectBank(await repository.read(`audio/${name}.8svx`), id),
            ),
        );
        this.songs = Object.fromEntries(songs);
        this.samples = banks.flat();
        this.introSamples = readIntroSamples(await repository.read("music/sblast.voc"));
    }
    send(message) {
        this.node?.port?.postMessage(message);
        this.player?.command(message);
    }
    configure({ music = true, effects = true }) {
        this.settings = { music, effects };
        this.send({ type: "settings", ...this.settings });
    }
    unlock() {
        if (this.disposed || !this.Context || !this.songs) return;
        try {
            this.context ??= new this.Context({ latencyHint: "interactive" });
            // Resume within the input gesture, before awaiting AudioWorklet loading.
            this.context.resume().catch((error) => this.report(error));
            if (!this.pending)
                this.pending = this.createOutput().catch((error) => {
                    this.pending = null;
                    this.report(error);
                });
        } catch (error) {
            this.report(error);
        }
    }
    async createOutput() {
        const options = {
            musicVolume: this.musicVolume,
            effectsVolume: this.effectsVolume,
            introSamples: this.introSamples,
        };
        if (this.context.audioWorklet && this.Node) {
            await this.context.audioWorklet.addModule(
                new URL("./audio/worklet.mjs", import.meta.url),
            );
            if (this.disposed) return;
            this.node = new this.Node(this.context, "tribes-amiga", {
                numberOfInputs: 0,
                numberOfOutputs: 1,
                outputChannelCount: [2],
                processorOptions: { songs: this.songs, samples: this.samples, ...options },
            });
            this.node.onprocessorerror = () =>
                this.report(new Error("Amiga audio processor failed"));
        } else {
            // AudioWorklet requires a secure context; retain audio on local IP HTTP servers.
            this.player = new TribesAudioPlayer(
                this.songs,
                this.samples,
                this.context.sampleRate,
                options,
            );
            this.node = this.context.createScriptProcessor(2048, 0, 2);
            this.node.onaudioprocess = ({ outputBuffer }) =>
                this.player.render(outputBuffer.getChannelData(0), outputBuffer.getChannelData(1));
        }
        this.send({ type: "settings", ...this.settings });
        if (this.track !== null) this.send({ type: "music", id: this.track });
        if (this.pendingEffect !== undefined) {
            this.send(this.pendingEffect);
            this.pendingEffect = undefined;
        }
        this.node.connect(this.context.destination);
    }
    report(error) {
        if (!this.disposed) this.onError(error);
    }
    setTribe(tribe) {
        this.tribe = tribe;
    }
    playTune(id) {
        const track = typeof id === "number" ? TUNES[id] : id;
        if (!track || track === this.track) return;
        this.track = track;
        this.send({ type: "music", id: track });
    }
    playEffect(id) {
        // Amiga 10272 selects a separate cave trapdoor sample.
        if (id === 8 && this.tribe === 2) id = 25;
        if (this.settings.effects) {
            if (!this.node) this.pendingEffect = { type: "effect", id };
            else this.send({ type: "effect", id });
        }
    }
    playFanfare(medal) {
        if (medal >= 1 && medal <= 3) this.playEffect(53 + medal);
    }
    playIntroEffect(id) {
        // Cue 79 is a synthesized-only event in DOS; it must not stop a PCM sound.
        if (!this.settings.effects || !Number.isInteger(id) || id < 54 || id > 78) return;
        const message = { type: "intro-effect", id };
        if (!this.node) this.pendingEffect = message;
        else this.send(message);
    }
    silence() {
        this.track = null;
        this.pendingEffect = undefined;
        this.send({ type: "silence" });
    }
    stopMusic() {
        this.track = null;
        this.send({ type: "stop-music" });
    }
    visibility(hidden) {
        if (!this.context) return;
        (hidden ? this.context.suspend() : this.context.resume()).catch((error) =>
            this.report(error),
        );
    }
    destroy() {
        if (this.disposed) return;
        this.disposed = true;
        this.silence();
        if (this.node) this.node.onaudioprocess = null;
        this.node?.disconnect();
        this.context?.close().catch(() => {});
    }
}
