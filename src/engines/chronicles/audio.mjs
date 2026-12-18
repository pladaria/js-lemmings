import { ChroniclesAudioResources } from "./audio/resources.mjs";
import { ChroniclesAudioPlayer } from "./audio/player.mjs";
import { CD_TEMPO_SCALE, chroniclesMusicSelection, ChroniclesMusicSource } from "./audio/music.mjs";

const CD_POLL_UPDATES = 40;

/** Browser audio boundary. PCM/GUS synthesis is native JavaScript; CD music streams Opus. */
export class ChroniclesAudio {
    constructor({
        Context = globalThis.AudioContext ?? globalThis.webkitAudioContext,
        Node = globalThis.AudioWorkletNode,
        Media = globalThis.Audio,
        musicSource = ChroniclesMusicSource.CD,
        matchCdTempo = true,
        musicVolume = 1,
        effectsVolume = 1,
        onError = (error) => console.error("Unable to play Chronicles audio:", error),
    } = {}) {
        if (![musicVolume, effectsVolume].every((v) => Number.isFinite(v) && v >= 0 && v <= 1))
            throw new RangeError("Audio volumes must be between 0 and 1");
        if (!Object.values(ChroniclesMusicSource).includes(musicSource))
            throw new RangeError("Unknown Chronicles music source");
        Object.assign(this, {
            Context,
            Node,
            Media,
            musicSource,
            matchCdTempo,
            musicVolume,
            effectsVolume,
            onError,
        });
        this.settings = { music: true, effects: true };
        this.selected = null;
        this.disposed = this.hidden = this.unlocked = false;
        this.poll = 0;
    }

    async load(repository) {
        this.resources = new ChroniclesAudioResources(repository);
        const [effects, banks] = await Promise.all([
            this.resources.loadEffects(),
            Promise.all(Array.from({ length: 9 }, (_, i) => this.resources.loadSong(i + 2))),
        ]);
        if (this.disposed) return;
        this.effects = effects;
        this.banks = new Map(banks.map((bank, index) => [index + 2, bank]));
    }

    report(error) {
        if (!this.disposed && error.name !== "AbortError") this.onError(error);
    }

    send(message) {
        this.node?.port?.postMessage(message);
        this.player?.command(message);
    }

    get needsGesture() {
        return !this.hidden && this.context?.state === "suspended";
    }

    unlock() {
        if (this.disposed) return;
        this.unlocked = true;
        try {
            if (this.Context && this.banks) {
                this.context ??= new this.Context({ latencyHint: "interactive" });
                this.context.resume().catch((error) => this.report(error));
                this.pending ??= this.createOutput().catch((error) => {
                    this.pending = null;
                    this.report(error);
                });
            }
            if (this.selected?.source === ChroniclesMusicSource.CD) this.playCD();
        } catch (error) {
            this.report(error);
        }
    }

    async createOutput() {
        const options = { musicVolume: this.musicVolume, effectsVolume: this.effectsVolume };
        if (this.context.audioWorklet && this.Node) {
            await this.context.audioWorklet.addModule(
                new URL("./audio/worklet.mjs", import.meta.url),
            );
            if (this.disposed) return;
            this.node = new this.Node(this.context, "chronicles-gus", {
                numberOfInputs: 0,
                numberOfOutputs: 1,
                outputChannelCount: [2],
                processorOptions: options,
            });
            this.node.onprocessorerror = () => this.report(new Error("GUS audio processor failed"));
        } else {
            // AudioWorklet is unavailable on HTTP local-IP origins, including mobile testing.
            this.player = new ChroniclesAudioPlayer(this.context.sampleRate, options);
            this.node = this.context.createScriptProcessor(2048, 0, 2);
            this.node.onaudioprocess = ({ outputBuffer }) =>
                this.player.render(outputBuffer.getChannelData(0), outputBuffer.getChannelData(1));
        }
        this.send({ type: "settings", ...this.settings });
        this.startGus();
        if (this.buffering) this.setBuffering(true);
        if (this.lastEffect) this.send({ type: "effect", sample: this.lastEffect });
        this.lastEffect = null;
        this.node.connect(this.context.destination);
        if (this.hidden) await this.context.suspend();
    }

    configure({ music = true, effects = true }) {
        const changed = music !== this.settings.music;
        this.settings = { music, effects };
        this.send({ type: "settings", music, effects });
        if (changed) {
            if (music) this.playCD();
            else this.media?.pause();
        }
    }

    music(id) {
        if (this.disposed) return;
        this.selected = chroniclesMusicSelection(id, this.musicSource);
        this.tempoScale = this.matchCdTempo ? (CD_TEMPO_SCALE[id] ?? 1) : 1;
        this.stopped = false;
        this.media?.pause();
        this.send({ type: "stop-music" });
        this.startGus();
        if (this.selected?.source === ChroniclesMusicSource.CD && this.Media) {
            this.media ??= new this.Media();
            this.media.onerror = () =>
                this.report(
                    new Error(`Unable to load Chronicles CD track ${this.selected?.track}`),
                );
            this.media.preload = "auto";
            this.media.volume = this.musicVolume;
            this.media.src = this.resources.cdURL(this.selected.track);
            this.playCD();
        }
    }

    startGus() {
        if (this.selected?.source === ChroniclesMusicSource.GUS && !this.stopped)
            this.send({
                type: "music",
                bank: this.banks?.get(this.selected.song),
                tempoScale: this.tempoScale,
            });
    }

    playCD() {
        if (
            this.unlocked &&
            !this.hidden &&
            !this.stopped &&
            this.settings.music &&
            this.selected?.source === ChroniclesMusicSource.CD &&
            this.media
        ) {
            const pending = this.media.play();
            pending?.catch((error) => {
                // A gesture can race a source change; the following gesture retries playback.
                if (error.name !== "NotAllowedError" && error.name !== "AbortError")
                    this.report(error);
            });
        }
    }

    effect(id) {
        if (this.settings.effects && Number.isInteger(id) && this.effects?.[id])
            this.queuedEffect = this.effects[id];
    }

    update() {
        // b2b5/b351 keep only the last valid effect queued during a world/frontend update.
        const sample = this.queuedEffect;
        this.queuedEffect = null;
        if (sample && this.settings.effects) {
            if (this.node) this.send({ type: "effect", sample });
            else this.lastEffect = sample;
        }
        // b895 polls CD completion with a forty-update countdown; HMI loops live in the song.
        if (
            this.selected?.source === ChroniclesMusicSource.CD &&
            this.settings.music &&
            !this.stopped
        ) {
            if (this.poll-- <= 0) {
                this.poll = CD_POLL_UPDATES;
                if (this.media?.ended) {
                    this.media.currentTime = 0;
                    this.playCD();
                }
            }
        }
    }

    stopMusic() {
        this.stopped = true;
        this.media?.pause();
        this.send({ type: "stop-music" });
    }

    setBuffering(waiting) {
        this.buffering = waiting;
        this.send({ type: "buffering", waiting });
    }

    visibility(hidden) {
        this.hidden = hidden;
        if (hidden) this.media?.pause();
        else this.playCD();
        if (this.context)
            (hidden ? this.context.suspend() : this.context.resume()).catch((error) =>
                this.report(error),
            );
    }

    destroy() {
        if (this.disposed) return;
        this.disposed = true;
        this.stopMusic();
        this.send({ type: "silence" });
        this.queuedEffect = this.lastEffect = null;
        if (this.media) {
            this.media.onerror = null;
            this.media.removeAttribute("src");
            this.media.load();
        }
        if (this.node) this.node.onaudioprocess = null;
        this.node?.disconnect();
        this.context?.close().catch(() => {});
    }
}
