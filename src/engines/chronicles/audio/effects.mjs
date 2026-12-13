import { BinaryReader } from "../assets/binary.mjs";

// L3CDGUS 0000:d412 supplies 3e80h to the HMI digital driver initialization descriptor.
export const EFFECT_SAMPLE_RATE = 16000;
const SAMPLE_END_TRIM_BYTES = 100;

/** L3CDGUS 0000:b381 and b2db: aligned storage strides and the original playback-length trim. */
export function readEffectBank(index, data) {
    const reader = new BinaryReader(index, "Chronicles effect index");
    const source = new BinaryReader(data, "Chronicles effect samples");
    if (reader.bytes.length % 4) throw new Error("Invalid effect index length");
    const samples = [];
    let position = 0;
    for (let id = 0; id < reader.bytes.length / 4; id++) {
        const storedLength = reader.u32(id * 4);
        const playbackLength = storedLength - SAMPLE_END_TRIM_BYTES;
        if (playbackLength < 0) throw new Error(`Invalid effect ${id} length`);
        const raw = source.slice(position, playbackLength);
        const pcm = Float32Array.from(raw, (byte) => (byte - 128) / 128);
        samples.push({
            id,
            sampleRate: EFFECT_SAMPLE_RATE,
            raw,
            pcm,
            storedLength,
            offset: position,
        });
        position += Math.ceil(storedLength / 4) * 4;
    }
    return samples;
}
