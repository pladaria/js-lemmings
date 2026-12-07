import { readArchive } from "../assets/archive.mjs";

/** Read data tables from the original Sound Images AdLib resource, without executing its driver. */
export class AdlibBank {
    constructor(archive, layout) {
        this.layout = layout;
        const sections = readArchive(archive);
        if (sections.length !== 1 || sections[0].data.length !== layout.decompressedSize)
            throw new Error("Unsupported ADLIB.DAT version");
        this.data = sections[0].data;
        this.volumeLevels = this.data.slice(layout.volumeLevels, layout.volumeLevels + 128);
        // Percussion patches also use wrapped byte pitches outside the 96 melodic entries.
        // Preserve the driver's resource-table lookups for those patches.
        this.pitches = Array.from({ length: 256 }, (_, note) => ({
            octave: this.byte(layout.pitchOctaves + note),
            frequency: this.word(
                layout.pitchFrequencies + (this.byte(layout.pitchNotes + note) & 15) * 32,
            ),
        }));
        this.songs = Array.from({ length: layout.songCount }, (_, i) => this.readSong(i + 1));
        this.effects = Array.from({ length: layout.effectCount }, (_, i) =>
            this.word(layout.effectPointers + (i + 1) * 2),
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
        const header = this.word(this.layout.musicPointers + id * 2);
        const channels = this.byte(header + 5);
        const tempo = this.byte(header + 4);
        if (channels < 1 || channels > (this.layout.maxMusicChannels ?? 4) || tempo === 0)
            throw new Error("Invalid AdLib song header");
        return {
            id,
            tempo,
            instruments: this.layout.musicBase + this.word(header + 2),
            channelLists: Array.from(
                { length: channels },
                (_, i) => this.layout.musicBase + this.word(header + 6 + i * 2),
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
        return this.layout.musicBase + relative;
    }
    effectInstrument(id) {
        return this.instrument(this.layout.effectInstruments, id);
    }
}
