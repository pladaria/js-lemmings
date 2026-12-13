import { BinaryReader } from "../assets/binary.mjs";

// GF1PATCH110 structures: original Gravis SDK, patch/instrument/layer/sample headers.
const PATCH_HEADER_BYTES = 129;
const INSTRUMENT_HEADER_BYTES = 63;
const LAYER_HEADER_BYTES = 47;
const SAMPLE_HEADER_BYTES = 96;

export const GusSampleMode = Object.freeze({
    SIXTEEN_BIT: 1,
    UNSIGNED: 2,
    LOOP: 4,
    BIDIRECTIONAL: 8,
    REVERSE: 16,
    SUSTAIN: 32,
    ENVELOPE: 64,
    CLAMPED_RELEASE: 128,
});

/** Read original GF1 patch samples and articulation metadata. */
export function readGusPatch(input, name = "GUS patch") {
    const reader = new BinaryReader(input, name);
    reader.require(0, PATCH_HEADER_BYTES);
    const signature = reader.text(0, 12);
    if (!["GF1PATCH100", "GF1PATCH110"].includes(signature) || reader.text(12, 10) !== "ID#000002")
        throw new Error(`${name}: unknown GUS patch format`);
    const instruments = [];
    let cursor = PATCH_HEADER_BYTES;
    let sampleCount = 0;
    for (let index = 0; index < reader.u8(82); index++) {
        reader.require(cursor, INSTRUMENT_HEADER_BYTES);
        const instrument = {
            id: reader.u16(cursor),
            name: reader.text(cursor + 2, 16),
            layers: [],
        };
        const layerCount = reader.u8(cursor + 22);
        cursor += INSTRUMENT_HEADER_BYTES;
        for (let layerIndex = 0; layerIndex < layerCount; layerIndex++) {
            reader.require(cursor, LAYER_HEADER_BYTES);
            const layer = { duplicate: reader.u8(cursor), id: reader.u8(cursor + 1), samples: [] };
            const count = reader.u8(cursor + 6);
            cursor += LAYER_HEADER_BYTES;
            for (let sampleIndex = 0; sampleIndex < count; sampleIndex++) {
                reader.require(cursor, SAMPLE_HEADER_BYTES);
                const bytes = reader.u32(cursor + 8);
                const mode = reader.u8(cursor + 55);
                const bytesPerSample = mode & GusSampleMode.SIXTEEN_BIT ? 2 : 1;
                if (bytes % bytesPerSample) throw new Error(`${name}: partial PCM sample`);
                const raw = reader.slice(cursor + SAMPLE_HEADER_BYTES, bytes);
                const pcmReader = new BinaryReader(raw, `${name} PCM`);
                const pcm = new Float32Array(bytes / bytesPerSample);
                for (let frame = 0; frame < pcm.length; frame++) {
                    const at = frame * bytesPerSample;
                    if (bytesPerSample === 2)
                        pcm[frame] =
                            mode & GusSampleMode.UNSIGNED
                                ? (pcmReader.u16(at) - 32768) / 32768
                                : pcmReader.i16(at) / 32768;
                    else
                        pcm[frame] =
                            mode & GusSampleMode.UNSIGNED
                                ? (pcmReader.u8(at) - 128) / 128
                                : pcmReader.i8(at) / 128;
                }
                const fraction = reader.u8(cursor + 7);
                layer.samples.push({
                    name: reader.text(cursor, 7),
                    mode,
                    sampleRate: reader.u16(cursor + 20),
                    lowFrequency: reader.u32(cursor + 22) / 1000,
                    highFrequency: reader.u32(cursor + 26) / 1000,
                    rootFrequency: reader.u32(cursor + 30) / 1000,
                    tuning: reader.i16(cursor + 34),
                    balance: reader.u8(cursor + 36),
                    envelopeRates: reader.slice(cursor + 37, 6),
                    envelopeOffsets: reader.slice(cursor + 43, 6),
                    tremolo: reader.slice(cursor + 49, 3),
                    vibrato: reader.slice(cursor + 52, 3),
                    loopStart: (reader.u32(cursor + 12) + (fraction & 15) / 16) / bytesPerSample,
                    loopEnd: (reader.u32(cursor + 16) + (fraction >>> 4) / 16) / bytesPerSample,
                    scaleFrequency: reader.u16(cursor + 56),
                    scaleFactor: reader.u16(cursor + 58),
                    raw,
                    pcm,
                });
                sampleCount++;
                cursor += SAMPLE_HEADER_BYTES + bytes;
            }
            instrument.layers.push(layer);
        }
        instruments.push(instrument);
    }
    if (sampleCount !== reader.u16(85)) throw new Error(`${name}: waveform count mismatch`);
    return {
        signature,
        description: reader.text(22, 60),
        voices: reader.u8(83),
        channels: reader.u8(84),
        masterVolume: reader.u16(87),
        instruments,
        trailingData: reader.slice(cursor, reader.bytes.length - cursor),
    };
}

/** Preserve each driver's program columns; explicit patch names are resolved case-insensitively. */
export function readGusConfiguration(text) {
    const melodic = new Map(),
        percussion = new Map(),
        options = [];
    for (const original of text.replaceAll("\x1a", "").split(/\r?\n/)) {
        const content = original.trim();
        if (!content || content.startsWith("#")) continue;
        // Sharps occur inside original patch names such as P_F#2.PAT.
        const fields = content.split(";", 1)[0].trim().split(/\s+/);
        if (!fields[0]) continue;
        if (fields[0] === "O") {
            options.push(fields.slice(1).map(Number));
            continue;
        }
        const match = /^([MP])(\d+)$/.exec(fields[0]);
        if (!match) throw new Error(`Unknown GUS configuration record: ${original}`);
        const patch = fields[5] ? `${fields[5].toLowerCase()}.pat` : null;
        const record = { id: Number(match[2]), programs: fields.slice(1, 5).map(Number), patch };
        (match[1] === "M" ? melodic : percussion).set(record.id, record);
    }
    return { melodic, percussion, options };
}
