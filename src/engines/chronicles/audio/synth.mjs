import tables from "./driver-data.generated.mjs";
import { GusSampleMode } from "./patch.mjs";

const GUS_VOICES = 32;
const DIGITAL_VOICES = 2;
// GF1 delivers 44,100 samples/s with fourteen active voices; HMI requests thirty-two.
export const GUS_SAMPLE_RATE = (44100 * 14) / GUS_VOICES;
const DRIVER_SAMPLE_RATE = 19293;
const FREQUENCY_SCALE = 512;
const VOLUME_SCALE = 16;
const MINIMUM_ENVELOPE = 5;
const MAXIMUM_ENVELOPE = 251;
const MAXIMUM_VOLUME = 4095;
const VOLUME_SCALARS = Float32Array.from({ length: MAXIMUM_VOLUME + 1 }, (_, index) =>
    index ? (1 / 1.002709201) ** (MAXIMUM_VOLUME - index) : 0,
);
const PAN_SCALARS = Array.from({ length: 16 }, (_, pan) => {
    const angle = (((pan - 7) / (pan < 7 ? 7 : 8) + 1) * Math.PI) / 4;
    return { left: Math.cos(angle), right: Math.sin(angle) };
});

export function gusVolumeScalar(volume) {
    return VOLUME_SCALARS[Math.max(0, Math.min(MAXIMUM_VOLUME, Math.ceil(volume)))];
}

export function gusNoteFrequency(note, sample) {
    const scaled =
        sample.scaleFrequency + ((note - sample.scaleFrequency) * sample.scaleFactor) / 1024;
    const lower = Math.max(0, Math.min(126, Math.floor(scaled)));
    return (
        (tables.noteFrequencies[lower] +
            (tables.noteFrequencies[Math.min(126, lower + 1)] - tables.noteFrequencies[lower]) *
                (scaled - lower)) /
        1000
    );
}

export function gusNoteVolume(velocity, volume, master = 127) {
    // GUS driver 5683: logarithmic velocity/channel tables, not linear MIDI amplitude.
    return Math.trunc(
        ((master + 64) * tables.velocity[velocity] * tables.velocity[volume]) / 48705,
    );
}

function pitchRatio(channel) {
    const amount = channel.bendRange * (channel.bend - 8192);
    const semitones = Math.abs(amount) / 8192;
    const lower = Math.floor(semitones),
        fraction = semitones - lower;
    const ratio = (note) => tables.pitchRatios[note % 12] * 2 ** Math.floor(note / 12);
    const value = Math.trunc(ratio(lower) + (ratio(lower + 1) - ratio(lower)) * fraction);
    return amount < 0 ? Math.trunc(1048576 / value) : value;
}

/** A semantic sample voice: PCM position, pitch, six envelope phases and held/released state. */
export class GusSampleVoice {
    constructor(sample, note, velocity, channel, outputRate) {
        Object.assign(this, { sample, note, velocity, channel, outputRate });
        this.position = sample.mode & GusSampleMode.REVERSE ? sample.pcm.length - 1 : 0;
        this.direction = sample.mode & GusSampleMode.REVERSE ? -1 : 1;
        this.looping = Boolean(sample.mode & GusSampleMode.LOOP);
        this.priority = 1;
        this.released = false;
        this.sustained = false;
        this.active = true;
        this.envelopePhase = 0;
        this.envelope = MINIMUM_ENVELOPE * VOLUME_SCALE;
        this.updatePitch();
        this.updateVolume();
        this.beginEnvelope(0);
    }

    updatePitch() {
        const frequency = gusNoteFrequency(this.note, this.sample);
        // 757c quantizes the sample-rate divisor first; 53aa then performs two rounded divides.
        const divisor = Math.floor(
            (DRIVER_SAMPLE_RATE * FREQUENCY_SCALE + Math.floor(this.sample.sampleRate / 2)) /
                this.sample.sampleRate,
        );
        const root = Math.round(this.sample.rootFrequency * 1000);
        const noteRatio = Math.floor(
            (Math.round(frequency * 1000) * FREQUENCY_SCALE + Math.floor(root / 2)) / root,
        );
        const base = Math.floor((noteRatio * FREQUENCY_SCALE + Math.floor(divisor / 2)) / divisor);
        const bent = Math.trunc((base * pitchRatio(this.channel)) / 1024);
        this.frequencyIncrement = bent;
        this.step = (bent * GUS_SAMPLE_RATE) / (FREQUENCY_SCALE * this.outputRate);
    }

    updateVolume() {
        this.volume = gusNoteVolume(this.velocity, this.channel.volume);
        this.target = this.envelopeTarget(this.envelopePhase);
    }

    envelopeTarget(phase) {
        return (
            Math.max(
                MINIMUM_ENVELOPE,
                Math.min(
                    MAXIMUM_ENVELOPE,
                    Math.trunc((this.sample.envelopeOffsets[phase] * this.volume) / 255),
                ),
            ) * VOLUME_SCALE
        );
    }

    beginEnvelope(phase) {
        this.envelopePhase = phase;
        this.target = this.envelopeTarget(phase);
        const rate = this.sample.envelopeRates[phase];
        this.envelopeStep = (((rate & 63) / 8 ** (rate >>> 6)) * GUS_SAMPLE_RATE) / this.outputRate;
    }

    release() {
        if (this.released) return;
        if (this.channel.sustain) {
            this.sustained = true;
            return;
        }
        this.released = true;
        this.priority += 32;
        this.sustained = false;
        if (
            !(this.sample.mode & GusSampleMode.ENVELOPE) ||
            this.sample.mode & GusSampleMode.CLAMPED_RELEASE
        ) {
            this.releaseStopsVoice = true;
            this.envelopePhase = 5;
            this.target = MINIMUM_ENVELOPE * VOLUME_SCALE;
            this.envelopeStep = (63 * GUS_SAMPLE_RATE) / this.outputRate;
        } else if (this.sample.mode & GusSampleMode.SUSTAIN) this.beginEnvelope(3);
    }

    advanceEnvelope() {
        if (this.envelopeComplete) return;
        if (this.envelope === this.target) {
            if (
                this.envelopePhase === 2 &&
                !this.released &&
                this.sample.mode & GusSampleMode.SUSTAIN
            )
                return;
            if (this.envelopePhase >= 5) {
                // 6011 exits the sustain loop and lets the remaining sample tail finish.
                this.envelopeComplete = true;
                this.looping = false;
                if (this.releaseStopsVoice) this.active = false;
                return;
            }
            this.beginEnvelope(this.envelopePhase + 1);
        }
        const change = this.target - this.envelope;
        this.envelope += Math.sign(change) * Math.min(Math.abs(change), this.envelopeStep);
    }

    next() {
        if (!this.active) return 0;
        const { pcm, mode, loopStart, loopEnd } = this.sample;
        const at = Math.floor(this.position);
        if (at < 0 || at >= pcm.length) {
            // The GUS driver (6011, 5fb3) only frees a finished sample after its envelope.
            // Keep the silent voice available for note-off if the same note retriggers first.
            this.advanceEnvelope();
            if (this.envelopeComplete) this.active = false;
            return 0;
        }
        const fraction = this.position - at;
        const value = pcm[at] + ((pcm[at + 1] ?? pcm[at]) - pcm[at]) * fraction;
        const result = value * gusVolumeScalar(this.envelope);
        this.advanceEnvelope();
        this.position += this.step * this.direction;
        if (this.looping) {
            if (this.direction > 0 && this.position >= loopEnd) {
                if (mode & GusSampleMode.BIDIRECTIONAL) {
                    this.direction = -1;
                    this.position = loopEnd - (this.position - loopEnd);
                } else
                    this.position = loopStart + ((this.position - loopEnd) % (loopEnd - loopStart));
            } else if (this.direction < 0 && this.position <= loopStart) {
                if (mode & GusSampleMode.BIDIRECTIONAL) {
                    this.direction = 1;
                    this.position = loopStart + (loopStart - this.position);
                } else
                    this.position = loopEnd - ((loopStart - this.position) % (loopEnd - loopStart));
            }
        }
        return result;
    }
}

/** Instrument mapping and MIDI controls used by the original HMI GUS music driver. */
export class ChroniclesGusSynth {
    constructor(bank, sampleRate) {
        Object.assign(this, { bank, sampleRate });
        this.channels = Array.from({ length: 16 }, () => ({
            program: null,
            volume: 100,
            pan: null,
            sustain: false,
            bend: 8192,
            bendRange: 2,
        }));
        this.voices = [];
        this.sequence = 0;
    }

    message(status, data) {
        const id = status & 15,
            channel = this.channels[id];
        const [key, value] = data;
        switch (status >>> 4) {
            case 8:
                this.noteOff(channel, key);
                break;
            case 9:
                if (value) this.noteOn(id, key, value);
                else this.noteOff(channel, key);
                break;
            case 11:
                if (key === 7) {
                    // ad06 scales the song and global 127 volumes separately, each with >> 7.
                    channel.volume = Math.trunc((Math.trunc((value * 127) / 128) * 127) / 128);
                    for (const voice of this.voices)
                        if (voice.channel === channel) voice.updateVolume();
                } else if (key === 10) channel.pan = value >>> 3;
                else if (key === 64) {
                    channel.sustain = value >= 64;
                    if (!channel.sustain)
                        for (const voice of this.voices)
                            if (voice.channel === channel && voice.sustained) voice.release();
                } else if ([120, 123, 124, 125, 126, 127].includes(key))
                    this.voices = this.voices.filter((voice) => voice.channel !== channel);
                break;
            case 12:
                channel.program = key;
                break;
            case 14:
                channel.bend = key + value * 128;
                for (const voice of this.voices) if (voice.channel === channel) voice.updatePitch();
                break;
        }
    }

    noteOff(channel, note) {
        // 5c08 releases the first matching note group; repeated same-pitch notes are independent.
        const first = this.voices
            .filter(
                (voice) =>
                    voice.active &&
                    voice.channel === channel &&
                    voice.note === note &&
                    !voice.released &&
                    !voice.sustained,
            )
            .sort((a, b) => a.number - b.number)[0];
        if (first)
            for (const voice of this.voices) if (voice.group === first.group) voice.release();
    }

    noteOn(id, note, velocity) {
        const channel = this.channels[id];
        const definition =
            id === 9
                ? this.bank.configuration.percussion.get(note)
                : this.bank.configuration.melodic.get(channel.program);
        const patch = this.bank.patches.get(definition?.patch);
        if (!patch) return;
        const group = {};
        for (const instrument of patch.instruments)
            for (const layer of instrument.layers) {
                const sample = layer.samples.find((candidate) => {
                    const hz = gusNoteFrequency(note, candidate);
                    return hz >= candidate.lowFrequency && hz <= candidate.highFrequency;
                });
                if (!sample) continue;
                const number = this.allocateVoice();
                const voice = new GusSampleVoice(sample, note, velocity, channel, this.sampleRate);
                voice.group = group;
                voice.number = number;
                voice.sequence = this.sequence++;
                this.voices.push(voice);
            }
    }

    allocateVoice() {
        this.voices = this.voices.filter((voice) => voice.active);
        for (let number = DIGITAL_VOICES; number < GUS_VOICES; number++)
            if (!this.voices.some((voice) => voice.number === number)) return number;
        // 684a prefers released notes (priority raised by 32), then the oldest allocation.
        const victim = [...this.voices].sort(
            (a, b) => b.priority - a.priority || a.sequence - b.sequence,
        )[0];
        this.voices = this.voices.filter((voice) => voice.group !== victim.group);
        return victim.number;
    }

    render(left, right, offset) {
        let l = 0,
            r = 0;
        for (const voice of this.voices) {
            const sample = voice.next();
            const pan = voice.channel.pan ?? voice.sample.balance;
            const scalars = PAN_SCALARS[pan];
            l += sample * scalars.left;
            r += sample * scalars.right;
        }
        left[offset] = l;
        right[offset] = r;
    }
}
