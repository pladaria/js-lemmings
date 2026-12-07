import { Opl2Synth } from "../../../audio/opl2.mjs";
import { AdlibSequencer, ADLIB_TICK_HZ } from "./sequencer.mjs";

/** Sample-clock transport shared by the AudioWorklet and offline audio tests. */
export class AdlibPlayer {
    constructor(bank, sampleRate, { musicVolume = 0.75, effectsVolume = 1.0 } = {}) {
        this.bank = bank;
        this.sampleRate = sampleRate;
        this.musicVolume = musicVolume;
        this.effectsVolume = effectsVolume;
        this.mode = 3;
        this.paused = false;
        this.track = null;
        this.reset();
    }
    reset() {
        const musicInstruments = this.sequencer?.musicInstruments ?? 0;
        this.synth = new Opl2Synth(this.sampleRate);
        this.sequencer = new AdlibSequencer(this.bank, (r, v) => this.synth.write(r, v));
        this.sequencer.musicInstruments = musicInstruments;
        this.samplesUntilTick = 0;
    }
    command(message) {
        switch (message.type) {
            case "music":
                this.track = message.id;
                if (this.mode === 3) this.sequencer.playSong(message.id);
                break;
            case "effect":
                if (this.mode) this.sequencer.queueEffect(message.id);
                break;
            case "mode":
                this.mode = message.mode;
                this.reset();
                if (this.mode === 3 && this.track !== null) this.sequencer.playSong(this.track);
                break;
            case "pause":
                this.paused = message.paused;
                break;
            case "stop":
                this.track = null;
                this.reset();
                break;
        }
    }
    render(output) {
        if (this.paused || this.mode === 0) {
            output.fill(0);
            return;
        }
        for (let i = 0; i < output.length; i++) {
            if (this.samplesUntilTick <= 0) {
                this.sequencer.tick();
                // Editions use four, five or six music voices; a free voice can become an effect.
                // Scale each role after FM synthesis to preserve the instrument's timbre.
                this.sequencer.channels.forEach((channel, index) => {
                    this.synth.channels[index].gain = channel.effect
                        ? this.effectsVolume
                        : this.musicVolume;
                });
                this.samplesUntilTick += this.sampleRate / ADLIB_TICK_HZ;
            }
            output[i] = this.synth.sample();
            this.samplesUntilTick--;
        }
    }
}
