import { OPERATOR_OFFSETS } from "../../../audio/registers.mjs";

export const ADLIB_TICK_HZ = 1193182 / 16384;

class AdlibChannel {
    constructor(index) {
        this.index = index;
        this.modulator = OPERATOR_OFFSETS[index];
        this.carrier = this.modulator + 3;
        this.active = false;
        this.effect = false;
        this.note = 0;
        this.duration = 0;
        this.remaining = 0;
        this.transpose = 0;
        this.slide = 0;
        this.frequencyHigh = 0;
        this.instrument = null;
        this.patternListStart = 0;
        this.patternListPosition = 0;
        this.position = 0;
    }
}

/** Native tracker sequencer: musical stream commands, not x86 instructions. */
export class AdlibSequencer {
    constructor(bank, writeRegister) {
        this.bank = bank;
        this.instrumentCommandBase = bank.layout.instrumentCommandBase ?? 0xc0;
        this.volumeCommand = bank.layout.volumeCommand ?? null;
        this.volumeCommandBase = Object.hasOwn(bank.layout, "volumeCommandBase")
            ? bank.layout.volumeCommandBase
            : 0xb0;
        this.write = writeRegister;
        this.channels = Array.from({ length: 9 }, (_, i) => new AdlibChannel(i));
        this.tempo = 1;
        this.tempoRemaining = 1;
        this.song = null;
        this.musicInstruments = 0;
        this.pendingEffect = null;
        this.ticks = 0;
        this.resetChip();
    }
    resetChip() {
        this.write(0x01, 0x20);
        this.write(0xbd, this.bank.layout.rhythmControl ?? 0xc0);
        this.write(0x08, 0);
        for (let i = 0; i < 9; i++) this.write(0xb0 + i, 0);
    }
    keyOff(channel) {
        this.write(0xb0 + channel.index, channel.frequencyHigh);
    }
    stop() {
        for (const channel of this.channels) {
            this.keyOff(channel);
            channel.active = false;
        }
        this.song = null;
        this.pendingEffect = null;
    }
    playSong(id) {
        const song = this.bank.songs[id - 1];
        if (!song) throw new RangeError(`Unknown AdLib song ${id}`);
        this.stop();
        this.resetChip();
        this.song = song;
        this.musicInstruments = song.instruments;
        this.tempo = song.tempo;
        this.tempoRemaining = 1;
        song.channelLists.forEach((start, i) => {
            const channel = this.channels[i];
            channel.patternListStart = start;
            channel.patternListPosition = start + 2;
            channel.position = this.bank.musicAddress(this.bank.word(start));
            channel.remaining = 1;
            channel.effect = false;
            channel.active = true;
        });
    }
    queueEffect(id) {
        if (!Number.isInteger(id) || id < 1 || id > this.bank.effects.length)
            throw new RangeError(`Unknown AdLib effect ${id}`);
        this.pendingEffect = id;
    }
    startPendingEffect() {
        if (this.pendingEffect === null) return;
        // The DOS allocator searches channels 8, 7, 6, 5, leaving channel 4 unused.
        for (let i = 8; i >= 5; i--) {
            const channel = this.channels[i];
            if (channel.active) continue;
            channel.active = true;
            channel.effect = true;
            channel.slide = 0;
            channel.position = this.bank.effects[this.pendingEffect - 1];
            this.pendingEffect = null;
            this.readEvent(channel);
            return;
        }
    }
    loadInstrument(channel, id) {
        const effectBank =
            channel.effect && channel.index >= (this.bank.layout.effectInstrumentFirstChannel ?? 5);
        const patch = effectBank
            ? this.bank.effectInstrument(id)
            : this.bank.instrument(this.musicInstruments, id);
        channel.instrument = patch;
        channel.transpose = patch.transpose;
        channel.volume = patch.volume;
        channel.carrierVolume = patch.carrierVolume;
        for (const [operator, offset] of [
            [patch.modulator, channel.modulator],
            [patch.carrier, channel.carrier],
        ]) {
            this.write(0x60 + offset, operator.attackDecay);
            this.write(0x80 + offset, operator.sustainRelease);
            this.write(0xe0 + offset, operator.waveform);
            this.write(0x20 + offset, operator.flags);
        }
        this.write(0xc0 + channel.index, patch.feedback);
        this.updateVolume(channel);
    }
    updateVolume(channel) {
        const patch = channel.instrument;
        if (!patch) throw new Error("AdLib volume command before instrument selection");
        this.write(
            0x40 + channel.modulator,
            this.bank.volumeLevels[channel.volume & 127] | patch.modulator.keyScale,
        );
        this.write(
            0x40 + channel.carrier,
            this.bank.volumeLevels[(patch.volume + channel.carrierVolume) & 127] |
                patch.carrier.keyScale,
        );
    }
    updatePitch(channel) {
        const note = (channel.note + channel.transpose + 4) & 255;
        const pitch = this.bank.pitches[note];
        let block = (pitch.octave - 1) & 255;
        let frequency = pitch.frequency;
        if (frequency & 0x8000) block = (block + 1) & 255;
        if (block & 128) {
            block = (block + 1) & 255;
            frequency = ((frequency << 16) >> 17) & 65535;
        }
        channel.frequencyHigh = ((frequency >>> 8) & 3) | ((block << 2) & 255);
        this.write(0xa0 + channel.index, frequency & 255);
        this.write(0xb0 + channel.index, channel.frequencyHigh | 0x20);
    }
    nextPattern(channel) {
        let destination = this.bank.word(channel.patternListPosition);
        if (destination === 0) {
            channel.patternListPosition = this.bank.musicAddress(
                this.bank.word(channel.patternListPosition + 2),
            );
            destination = this.bank.word(channel.patternListPosition);
        }
        channel.patternListPosition += 2;
        channel.position = this.bank.musicAddress(destination);
    }
    readEvent(channel) {
        for (let commands = 0; commands < 512; commands++) {
            const command = this.bank.byte(channel.position++);
            if (command < 0x80) {
                channel.note = command;
                this.keyOff(channel);
                this.updatePitch(channel);
                channel.remaining = channel.duration;
                return;
            }
            if (command >= 0xe0) channel.duration = command - 0xdf;
            else if (command >= this.instrumentCommandBase)
                this.loadInstrument(channel, command - this.instrumentCommandBase);
            else if (
                command === this.volumeCommand ||
                (this.volumeCommandBase !== null && command >= this.volumeCommandBase)
            ) {
                channel.volume = this.bank.byte(channel.position++);
                this.updateVolume(channel);
            } else
                switch (command) {
                    case 0x80:
                        this.nextPattern(channel);
                        break;
                    case 0x81:
                        this.keyOff(channel);
                        channel.slide = 0;
                        channel.remaining = channel.duration;
                        return;
                    case 0x82:
                        channel.remaining = channel.duration;
                        return;
                    case 0x83:
                        this.stop();
                        return;
                    case 0x84:
                        channel.transpose = this.bank.byte(channel.position++);
                        break;
                    case 0x85:
                        this.keyOff(channel);
                        channel.active = false;
                        return;
                    case 0x86:
                        channel.slide = 1;
                        break;
                    case 0x87:
                        channel.slide = -1;
                        break;
                    default:
                        throw new Error(`Unknown AdLib stream command ${command.toString(16)}`);
                }
        }
        throw new Error("AdLib command loop without a timed event");
    }
    tick() {
        this.ticks++;
        this.startPendingEffect();
        this.tempoRemaining = (this.tempoRemaining - 1) & 255;
        for (const channel of this.channels) {
            if (!channel.active || (!channel.effect && this.tempoRemaining !== 0)) continue;
            channel.remaining = (channel.remaining - 1) & 255;
            if (channel.remaining === 0) this.readEvent(channel);
            else {
                if (channel.slide) {
                    channel.note = (channel.note + channel.slide) & 255;
                    this.updatePitch(channel);
                }
                if (
                    channel.instrument &&
                    channel.remaining === channel.instrument.keyOffBeforeEnd &&
                    this.bank.byte(channel.position) !== 0x82
                ) {
                    this.keyOff(channel);
                    channel.slide = 0;
                }
            }
        }
        if (this.tempoRemaining === 0) this.tempoRemaining = this.tempo;
    }
}
