import { readArchive } from "../assets/archive.mjs";

const MUSIC_BASE = 0x0b6e;
const EFFECT_INSTRUMENTS = 0x54e3;
const EFFECT_POINTERS = 0x55e3;

/** Read data tables from the original Sound Images AdLib resource, without executing its driver. */
export class AdlibBank {
    constructor(archive) {
        const sections = readArchive(archive);
        if (sections.length !== 1 || sections[0].data.length !== 22125)
            throw new Error("Unsupported ADLIB.DAT version");
        this.data = sections[0].data;
        this.volumeLevels = this.data.slice(0x08a7, 0x0927);
        // Percussion patches also use wrapped byte pitches outside the 96 melodic entries.
        // Preserve the driver's resource-table lookups for those patches.
        this.pitches = Array.from({ length: 256 }, (_, note) => ({
            octave: this.byte(0x0aa7 + note),
            frequency: this.word(0x0927 + (this.byte(0x0b07 + note) & 15) * 32),
        }));
        this.songs = Array.from({ length: 21 }, (_, i) => this.readSong(i + 1));
        this.effects = Array.from({ length: 18 }, (_, i) =>
            this.word(EFFECT_POINTERS + (i + 1) * 2),
        );
    }
    byte(offset) {
        if (!Number.isInteger(offset) || offset < 0 || offset >= this.data.length)
            throw new Error(`AdLib resource offset out of bounds: ${offset}`);
        return this.data[offset];
    }
    word(offset) {
        return this.byte(offset) | (this.byte(offset + 1) << 8);
    }
    readSong(id) {
        const header = this.word(0x0b6c + id * 2);
        const channels = this.byte(header + 5);
        const tempo = this.byte(header + 4);
        if (channels < 1 || channels > 4 || tempo === 0)
            throw new Error("Invalid AdLib song header");
        return {
            id,
            tempo,
            instruments: MUSIC_BASE + this.word(header + 2),
            channelLists: Array.from(
                { length: channels },
                (_, i) => MUSIC_BASE + this.word(header + 6 + i * 2),
            ),
        };
    }
    instrument(table, id) {
        if (id < 1 || id > 32) throw new Error(`Invalid AdLib instrument ${id}`);
        const p = table + (id - 1) * 16;
        return {
            modulator: {
                attackDecay: this.byte(p),
                sustainRelease: this.byte(p + 2),
                flags: this.byte(p + 4),
                waveform: this.byte(p + 6),
                keyScale: (this.byte(p + 12) << 2) & 0xc0,
            },
            carrier: {
                attackDecay: this.byte(p + 1),
                sustainRelease: this.byte(p + 3),
                flags: this.byte(p + 5),
                waveform: this.byte(p + 7),
                keyScale: (this.byte(p + 12) << 6) & 0xc0,
            },
            transpose: this.byte(p + 8),
            feedback: this.byte(p + 9),
            volume: this.byte(p + 10),
            carrierVolume: this.byte(p + 11),
            keyOffBeforeEnd: this.byte(p + 14),
        };
    }
    musicAddress(relative) {
        return MUSIC_BASE + relative;
    }
    effectInstrument(id) {
        return this.instrument(EFFECT_INSTRUMENTS, id);
    }
}
