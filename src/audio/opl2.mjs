import { OPERATOR_OFFSETS } from "./sequencer.mjs";

const CHIP_RATE = 3579545 / 72;
const MULTIPLIERS = [0.5, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 12, 12, 15, 15];
const WAVE_SIZE = 1024;
const WAVES = Array.from({ length: 4 }, () => new Float32Array(WAVE_SIZE));
const GAIN = Float32Array.from({ length: 1024 }, (_, i) => 10 ** ((-i * 0.1875) / 20));
for (let i = 0; i < WAVE_SIZE; i++) {
    const sine = Math.sin(((i + 0.5) * Math.PI * 2) / WAVE_SIZE);
    WAVES[0][i] = sine;
    WAVES[1][i] = i < 512 ? sine : 0;
    WAVES[2][i] = Math.abs(sine);
    WAVES[3][i] = (i & 256) === 0 ? Math.abs(sine) : 0;
}

class Operator {
    constructor(sampleRate) {
        this.sampleRate = sampleRate;
        this.phase = 0;
        this.envelope = 511;
        this.stage = "off";
        this.flags = 0;
        this.level = 0;
        this.attackDecay = 0;
        this.sustainRelease = 0;
        this.waveform = 0;
        this.increment = 0;
        this.attenuation = 0;
        this.attack = 1;
        this.decay = 0;
        this.release = 0;
        this.instantAttack = false;
    }
    configure(frequency, block, fNumber, noteSelect) {
        this.increment = (frequency * MULTIPLIERS[this.flags & 15]) / this.sampleRate;
        const keyCode = block * 2 + ((fNumber >>> (noteSelect ? 8 : 9)) & 1);
        const scaling = this.flags & 0x10 ? keyCode : keyCode >>> 2;
        const rate = (n) => (n === 0 ? 0 : Math.min(63, n * 4 + scaling));
        const attackRate = rate(this.attackDecay >>> 4);
        const decayRate = rate(this.attackDecay & 15);
        const releaseRate = rate(this.sustainRelease & 15);
        // Continuous envelope approximation, measured in OPL attenuation steps (0.1875 dB).
        // The YM3812's quantized envelope clock and analog output are not modeled bit for bit.
        this.instantAttack = attackRate >= 60;
        const attackTime = 2.826 / 2 ** ((attackRate - 4) / 4);
        this.attack = attackRate ? Math.exp(-Math.log(1024) / (attackTime * this.sampleRate)) : 1;
        this.decay = decayRate ? 511 / ((this.sampleRate * 39.28) / 2 ** ((decayRate - 4) / 4)) : 0;
        this.release = releaseRate
            ? 511 / ((this.sampleRate * 39.28) / 2 ** ((releaseRate - 4) / 4))
            : 0;
        const keyLevel = Math.max(0, block - 1 + Math.log2(Math.max(1, fNumber) / 512)) * 32;
        const keyScale = [0, 0.5, 0.25, 1][this.level >>> 6];
        this.attenuation = (this.level & 63) * 4 + keyLevel * keyScale;
        const sustain = this.sustainRelease >>> 4;
        this.sustain = sustain === 15 ? 496 : sustain * 16;
    }
    key(on) {
        if (on) {
            this.phase = 0;
            this.stage = "attack";
        } else if (this.stage !== "off") this.stage = "release";
    }
    sample(modulation, tremolo, vibrato, waveformsEnabled) {
        switch (this.stage) {
            case "off":
                return 0;
            case "attack":
                this.envelope = this.instantAttack ? 0 : (this.envelope + 1) * this.attack - 1;
                if (this.envelope <= 0) {
                    this.envelope = 0;
                    this.stage = "decay";
                }
                break;
            case "decay":
                this.envelope += this.decay;
                if (this.envelope >= this.sustain) this.stage = "sustain";
                break;
            case "sustain":
                if (!(this.flags & 0x20)) this.envelope += this.release;
                break;
            case "release":
                this.envelope += this.release;
                break;
        }
        if (this.envelope >= 511 && this.stage !== "attack") {
            this.envelope = 511;
            this.stage = "off";
            return 0;
        }
        this.phase += this.increment * (this.flags & 0x40 ? vibrato : 1);
        this.phase -= Math.floor(this.phase);
        const attenuation = this.envelope + this.attenuation + (this.flags & 0x80 ? tremolo : 0);
        const amplitude = GAIN[Math.min(1023, Math.max(0, attenuation | 0))];
        const wave = WAVES[waveformsEnabled ? this.waveform & 3 : 0];
        return wave[((this.phase + modulation) * WAVE_SIZE) & (WAVE_SIZE - 1)] * amplitude;
    }
}

/** Two-operator FM synthesis for the melodic OPL2 mode used by Lemmings. */
export class Opl2Synth {
    constructor(sampleRate, { channelGains = [] } = {}) {
        if (!Number.isFinite(sampleRate) || sampleRate < 8000)
            throw new RangeError("Invalid audio sample rate");
        this.sampleRate = sampleRate;
        this.registers = new Uint8Array(256);
        this.operators = new Map();
        this.channels = OPERATOR_OFFSETS.map((offset, index) => {
            const modulator = new Operator(sampleRate),
                carrier = new Operator(sampleRate);
            this.operators.set(offset, modulator);
            this.operators.set(offset + 3, carrier);
            return {
                modulator,
                carrier,
                feedback: 0,
                additive: false,
                previous: 0,
                older: 0,
                gain: channelGains[index] ?? 1,
            };
        });
        this.time = 0;
        this.dcInput = 0;
        this.dcOutput = 0;
        this.dcDecay = Math.exp((-2 * Math.PI * 12) / sampleRate);
    }
    configureChannel(index) {
        const channel = this.channels[index];
        const high = this.registers[0xb0 + index];
        const block = (high >>> 2) & 7;
        const fNumber = this.registers[0xa0 + index] | ((high & 3) << 8);
        const frequency = CHIP_RATE * fNumber * 2 ** (block - 20);
        const noteSelect = this.registers[8] & 0x40;
        channel.modulator.configure(frequency, block, fNumber, noteSelect);
        channel.carrier.configure(frequency, block, fNumber, noteSelect);
    }
    write(register, value) {
        const previous = this.registers[register];
        this.registers[register] = value;
        if (register >= 0xa0 && register <= 0xa8) this.configureChannel(register - 0xa0);
        else if (register >= 0xb0 && register <= 0xb8) {
            const index = register - 0xb0;
            this.configureChannel(index);
            if ((previous ^ value) & 0x20) {
                const on = !!(value & 0x20),
                    channel = this.channels[index];
                channel.modulator.key(on);
                channel.carrier.key(on);
                if (on) channel.previous = channel.older = 0;
            }
        } else if (register >= 0xc0 && register <= 0xc8) {
            const channel = this.channels[register - 0xc0];
            const feedback = (value >>> 1) & 7;
            channel.feedback = feedback ? 2 ** (feedback - 7) : 0;
            channel.additive = !!(value & 1);
        } else if (register === 8) {
            for (let i = 0; i < 9; i++) this.configureChannel(i);
        } else {
            const operator = this.operators.get(register & 31);
            if (!operator) return;
            const property = {
                0x20: "flags",
                0x40: "level",
                0x60: "attackDecay",
                0x80: "sustainRelease",
                0xe0: "waveform",
            }[register & 0xe0];
            if (!property) return;
            operator[property] = value;
            const offset = register & 31;
            const index = OPERATOR_OFFSETS.findIndex((o) => o === offset || o + 3 === offset);
            this.configureChannel(index);
        }
    }
    sample() {
        const amPhase = (this.time * 3.7) % 1;
        const tremolo =
            ((1 - Math.abs(amPhase * 2 - 1)) * (this.registers[0xbd] & 0x80 ? 4.8 : 1)) / 0.1875;
        const vibrato =
            1 +
            Math.sin(this.time * 6.1 * Math.PI * 2) *
                (this.registers[0xbd] & 0x40 ? 0.007 : 0.0035);
        const waveforms = this.registers[1] & 0x20;
        let output = 0;
        for (const channel of this.channels) {
            const feedback = (channel.previous + channel.older) * channel.feedback;
            const modulator = channel.modulator.sample(feedback, tremolo, vibrato, waveforms);
            const carrier = channel.carrier.sample(
                channel.additive ? 0 : modulator * 4,
                tremolo,
                vibrato,
                waveforms,
            );
            channel.older = channel.previous;
            channel.previous = modulator;
            output += (carrier + (channel.additive ? modulator : 0)) * channel.gain;
        }
        this.time += 1 / this.sampleRate;
        // Remove the DC component of rectified waveforms before the mono mix reaches Web Audio.
        const mixed = output / 9;
        const filtered = mixed - this.dcInput + this.dcDecay * this.dcOutput;
        this.dcInput = mixed;
        this.dcOutput = filtered;
        return Math.max(-1, Math.min(1, filtered));
    }
}
