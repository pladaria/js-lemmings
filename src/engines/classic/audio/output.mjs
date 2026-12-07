import { AdlibBank } from "./bank.mjs";

/** Browser audio boundary. The original resource is data; all playback is native JavaScript. */
export class AdlibAudio {
    constructor({
        definition,
        Context = globalThis.AudioContext,
        Node = globalThis.AudioWorkletNode,
        onError = () => {},
        musicVolume = 0.75,
        effectsVolume = 1.0,
    } = {}) {
        if (
            ![musicVolume, effectsVolume].every(
                (volume) => Number.isFinite(volume) && volume >= 0 && volume <= 1,
            )
        )
            throw new RangeError("Audio volumes must be between 0 and 1");
        this.definition = definition;
        this.Context = Context;
        this.Node = Node;
        this.onError = onError;
        this.musicVolume = musicVolume;
        this.effectsVolume = effectsVolume;
        this.currentMode = 3;
        this.track = null;
        this.paused = false;
        this.disposed = false;
    }
    async load(repository) {
        this.archive = await repository.read(this.definition.filename);
        // Validate early so a missing or incompatible resource is reported at startup.
        new AdlibBank(this.archive, this.definition.bank);
    }
    get mode() {
        return this.currentMode;
    }
    set mode(value) {
        if (![0, 1, 3].includes(value)) throw new RangeError("Invalid audio mode");
        this.currentMode = value;
        this.send({ type: "mode", mode: value });
    }
    send(message) {
        this.node?.port.postMessage(message);
    }
    unlock() {
        if (this.disposed || !this.Context || !this.Node || !this.archive) return;
        try {
            this.context ??= new this.Context({ latencyHint: "interactive" });
            // Resume synchronously from the gesture, before awaiting module loading.
            this.context.resume().catch((error) => {
                if (!this.disposed) this.onError(error);
            });
            if (!this.pending)
                this.pending = this.createNode().catch((error) => {
                    this.pending = null;
                    if (!this.disposed) this.onError(error);
                });
        } catch (error) {
            this.onError(error);
        }
    }
    async createNode() {
        await this.context.audioWorklet.addModule(new URL("./worklet.mjs", import.meta.url));
        if (this.disposed) return;
        this.node = new this.Node(this.context, "lemmings-adlib", {
            numberOfInputs: 0,
            numberOfOutputs: 1,
            outputChannelCount: [1],
            processorOptions: {
                archive: this.archive,
                bankLayout: this.definition.bank,
                musicVolume: this.musicVolume,
                effectsVolume: this.effectsVolume,
            },
        });
        this.node.onprocessorerror = () => this.onError(new Error("AdLib audio processor failed"));
        this.send({ type: "mode", mode: this.mode });
        this.send({ type: "pause", paused: this.paused });
        if (this.track !== null) this.send({ type: "music", id: this.track });
        this.node.connect(this.context.destination);
    }
    effect(name) {
        const id = typeof name === "number" ? name : this.definition.effects[name];
        if (this.mode && id >= 1 && id <= this.definition.bank.effectCount)
            this.send({ type: "effect", id });
    }
    playMusic(track) {
        this.track = track;
        this.send({ type: "music", id: track });
    }
    pause(paused) {
        this.paused = paused;
        this.send({ type: "pause", paused });
    }
    stop() {
        this.track = null;
        this.send({ type: "stop" });
    }
    destroy() {
        this.disposed = true;
        this.node?.disconnect();
        this.context?.close().catch((error) => this.onError(error));
    }
}
