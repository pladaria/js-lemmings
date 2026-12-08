/** Bounded big-endian reads for immutable Amiga audio data. */
class AudioData {
    constructor(bytes) {
        this.bytes = bytes;
        this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    }
    slice(offset, length) {
        if (
            !Number.isInteger(offset) ||
            offset < 0 ||
            length < 0 ||
            !Number.isInteger(length) ||
            offset + length > this.bytes.length
        )
            throw new RangeError("Truncated Amiga audio resource");
        return this.bytes.subarray(offset, offset + length);
    }
    byte(offset) {
        return this.slice(offset, 1)[0];
    }
    word(offset) {
        this.slice(offset, 2);
        return this.view.getUint16(offset);
    }
    long(offset) {
        this.slice(offset, 4);
        return this.view.getUint32(offset);
    }
    text(offset, length) {
        return String.fromCharCode(...this.slice(offset, length));
    }
    pcm(offset, length) {
        const bytes = this.slice(offset, length);
        return new Int8Array(bytes.buffer, bytes.byteOffset, bytes.length);
    }
}
const signed = (byte) => (byte << 24) >> 24;

/** The original modules use MMD0, four tracks, PCM instruments and legacy MED timing. */
export function readMed(bytes) {
    const data = new AudioData(bytes);
    if (data.text(0, 4) !== "MMD0" || data.long(4) !== bytes.length)
        throw new Error("Expected an original MMD0 music module");
    const song = data.long(8),
        blocks = data.long(16),
        samples = data.long(24);
    const extension = data.long(32);
    data.slice(song, 788);
    const blockCount = data.word(song + 504),
        orderCount = data.word(song + 506);
    const sampleCount = data.byte(song + 787);
    if (!blockCount || !orderCount || orderCount > 256 || sampleCount > 63)
        throw new RangeError("Invalid MMD0 song dimensions");
    const orders = [...data.slice(song + 508, orderCount)];
    if (orders.some((index) => index >= blockCount)) throw new RangeError("Invalid MMD0 order");
    const patterns = Array.from({ length: blockCount }, (_, index) => {
        const offset = data.long(blocks + index * 4);
        if (data.byte(offset) !== 4) throw new Error("Expected four MED tracks");
        const rows = data.byte(offset + 1) + 1;
        const events = data.slice(offset + 2, rows * 12);
        for (let at = 0; at < events.length; at += 3)
            if (![0, 1, 2, 3, 9, 11, 12, 15].includes(events[at + 1] & 15))
                throw new Error("Unsupported command in original MED module");
        return { rows, events };
    });
    const instrumentExtension = extension ? data.long(extension + 4) : 0;
    const extensionCount = extension ? data.word(extension + 8) : 0;
    const extensionSize = extension ? data.word(extension + 10) : 0;
    const instruments = Array.from({ length: sampleCount }, (_, index) => {
        const offset = data.long(samples + index * 4);
        if (!offset) return null;
        if (data.word(offset + 4) !== 0) throw new Error("Expected PCM MED instrument");
        const length = data.long(offset) & ~1;
        const loopStart = data.word(song + index * 8) * 2;
        const loopLength = data.word(song + index * 8 + 2) * 2;
        // Classic instrument 13 has an original one-word loop overrun.
        // Keep its loop dimensions with a zero guard word instead of reading host memory.
        const extent = Math.max(length, loopLength > 2 ? loopStart + loopLength : 0);
        if (extent > length + 2) throw new RangeError("Invalid MED sample loop");
        data.slice(offset + 6, length);
        const pcm = new Int8Array(extent);
        pcm.set(data.pcm(offset + 6, length));
        const available = Math.min(extent, bytes.length - offset - 6);
        pcm.set(data.pcm(offset + 6, available));
        const extra =
            instrumentExtension && index < extensionCount && extensionSize >= 2
                ? instrumentExtension + index * extensionSize
                : 0;
        return {
            pcm,
            offset: offset + 6,
            length,
            loopStart,
            loopLength,
            volume: data.byte(song + index * 8 + 6),
            transpose: signed(data.byte(song + index * 8 + 7)),
            hold: extra ? data.byte(extra) : 0,
            decay: extra ? data.byte(extra + 1) : 0,
        };
    });
    const speed = data.byte(song + 769),
        tempo = data.word(song + 764);
    if (!speed || !tempo || tempo > 240) throw new RangeError("Invalid legacy MED tempo");
    return {
        orders,
        patterns,
        instruments,
        speed,
        tempo,
        transpose: signed(data.byte(song + 766)),
        flags: data.byte(song + 767),
        trackVolumes: [...data.slice(song + 770, 4)],
        masterVolume: data.byte(song + 786),
    };
}

/** SoundPlayer binds concatenated 8SVX forms at IDs 1, 20 and 54. */
export function readEffectBank(bytes, firstId) {
    const data = new AudioData(bytes),
        samples = [];
    let at = 0;
    while (at < bytes.length) {
        if (data.text(at, 4) !== "FORM" || data.text(at + 8, 4) !== "8SVX")
            throw new Error("Expected FORM 8SVX effect bank");
        const end = at + 8 + data.long(at + 4);
        data.slice(at, end - at);
        let header,
            body,
            name = "",
            position = at + 12;
        while (position < end) {
            const id = data.text(position, 4),
                length = data.long(position + 4);
            const start = position + 8;
            if (start + length > end) throw new RangeError("Invalid 8SVX chunk");
            if (id === "VHDR") {
                if (length !== 20) throw new Error("Invalid 8SVX header");
                header = start;
            } else if (id === "BODY") body = { start, length };
            else if (id === "NAME") name = data.text(start, length).replace(/\0+$/, "");
            position = start + length + (length & 1);
        }
        if (position !== end || header === undefined || !body)
            throw new Error("Incomplete 8SVX sample");
        if (data.byte(header + 14) !== 1 || data.byte(header + 15) !== 0)
            throw new Error("Expected uncompressed single-octave 8SVX sample");
        const length = data.long(header) & ~1,
            loopLength = data.long(header + 4) & ~1;
        if (length + loopLength > body.length) throw new RangeError("Invalid 8SVX lengths");
        samples.push({
            id: firstId + samples.length,
            name,
            pcm: data.pcm(body.start, body.length),
            offset: body.start,
            length,
            loopStart: data.long(header),
            loopLength,
            nominalRate: data.word(header + 12),
        });
        at = end + (end & 1);
    }
    return samples;
}
