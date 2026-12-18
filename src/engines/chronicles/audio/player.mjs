import { ChroniclesGusSynth } from "./synth.mjs";
import { ChroniclesHmiSequencer, HMI_TICK_RATE } from "./sequencer.mjs";

/** Audio-clock rendering shared by the worklet, HTTP fallback and offline verification. */
export class ChroniclesAudioPlayer {
    constructor(sampleRate, { musicVolume = 1, effectsVolume = 1 } = {}) {
        Object.assign(this, { sampleRate, musicVolume, effectsVolume });
        this.musicEnabled = this.effectsEnabled = true;
        this.frame = 0;
        this.effectPosition = 0;
    }

    command(message) {
        switch (message.type) {
            case "buffering":
                this.buffering = message.waiting;
                break;
            case "music":
                this.bank = message.bank;
                this.tempoScale = message.tempoScale ?? 1;
                this.startMusic();
                break;
            case "effect":
                if (this.effectsEnabled) {
                    this.effect = message.sample;
                    this.effectPosition = 0;
                }
                break;
            case "settings":
                this.effectsEnabled = message.effects;
                if (this.musicEnabled !== message.music) {
                    this.musicEnabled = message.music;
                    if (message.music) this.startMusic();
                    else this.stopMusic();
                }
                break;
            case "stop-music":
                this.bank = null;
                this.stopMusic();
                break;
            case "silence":
                this.bank = null;
                this.stopMusic();
                this.effect = null;
                break;
        }
    }

    startMusic() {
        this.stopMusic();
        if (!this.bank || !this.musicEnabled) return;
        this.synth = new ChroniclesGusSynth(this.bank, this.sampleRate);
        this.sequencer = new ChroniclesHmiSequencer(this.bank.song, (status, data) =>
            this.synth.message(status, data),
        );
        const tickRate = this.bank.song.tickRateField || HMI_TICK_RATE;
        this.framesPerTick = this.sampleRate / (tickRate * this.tempoScale);
        this.nextTick = this.frame + this.framesPerTick;
    }

    stopMusic() {
        this.synth = this.sequencer = null;
    }

    render(left, right) {
        left.fill(0);
        right.fill(0);
        // Keep the sequencer and every sample cursor at the stalled movie frame.
        if (this.buffering) return;
        for (let index = 0; index < left.length; index++, this.frame++) {
            while (this.sequencer?.playing && this.frame >= this.nextTick) {
                this.sequencer.tick();
                this.nextTick += this.framesPerTick;
            }
            if (this.synth) {
                this.synth.render(left, right, index);
                left[index] *= this.musicVolume;
                right[index] *= this.musicVolume;
            }
            if (this.effect) {
                const { pcm, sampleRate } = this.effect;
                const at = Math.floor(this.effectPosition);
                if (at >= pcm.length) this.effect = null;
                else {
                    const value = pcm[at] * this.effectsVolume;
                    left[index] += value;
                    right[index] += value;
                    this.effectPosition += sampleRate / this.sampleRate;
                }
            }
        }
    }
}
