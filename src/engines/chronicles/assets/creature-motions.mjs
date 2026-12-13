import { BinaryReader } from "./binary.mjs";

// Original resident DS:4bb4 maps creature animation poses to CREDATA3 records.
const motionOffsets = [
    0x0013, 0x003e, 0x0069, 0x0094, 0x00bf, 0x0102, 0x0145, 0x0158, 0x0193, 0x01a6, 0x01b9, 0x01f4,
    0x0207, 0x0222, 0x0235, 0x0248, 0x0263, 0x0276, 0x0289, 0x02c4, 0x02ff, 0x033a, 0x0375, 0x03e0,
    0x044b, 0x04b6, 0x04f1, 0x052c, 0x0567, 0x05a2, 0x05d5, 0x0608, 0x063b, 0x066e, 0x06a9, 0x06e4,
    0x071f, 0x075a, 0x078d, 0x07c0, 0x07f3, 0x0826, 0x0851, 0x087c, 0x08a7, 0x08d2, 0x090d, 0x0948,
    0x097b, 0x09ae, 0x0a09, 0x0a64, 0x0a9f, 0x0afa, 0x0b55, 0x0b70, 0x0b8b, 0x0ba6, 0x0bc1, 0x0bdc,
    0x0bf7, 0x0c12, 0x0c2d, 0x0c40, 0x0c53, 0x0c66, 0x0c79, 0x0cc4, 0x0d0f, 0x0d3a, 0x0d65, 0x0d80,
    0x0d9b, 0x0db6, 0x0dd1, 0x0dfc, 0x0e47, 0x0e92, 0x0edd, 0x0f28, 0x0f6b, 0x0fae, 0x0ff1, 0x1034,
    0x106f, 0x10aa, 0x10e5, 0x1120, 0x115b, 0x1196, 0x11d1, 0x120c, 0x122f, 0x1252, 0x1265, 0x1278,
    0x128b, 0x129e, 0x12e1, 0x1324, 0x13df, 0x149a, 0x1545, 0x15f0, 0x166b, 0x16e6, 0x16f9,
];

/** Creature clips have independent width, height and graphics-bank fields. */
export class ChroniclesCreatureMotions {
    constructor(input) {
        this.reader = new BinaryReader(input, "Chronicles creature motion data");
        this.clips = new Map();
    }

    pose(id) {
        if (!Number.isInteger(id) || id < 1 || id > motionOffsets.length)
            throw new RangeError("Invalid Chronicles creature pose");
        return this.clip(motionOffsets[id - 1]);
    }

    /** Overlay 2:8ee3 reads a ten-byte header, eight-byte frames and a final graphics-bank byte. */
    clip(offset) {
        if (!this.clips.has(offset)) {
            const reader = this.reader;
            const count = reader.u16(offset);
            reader.require(offset, 10 + count * 8 + 1);
            this.clips.set(offset, {
                offset,
                width: reader.u16(offset + 2),
                height: reader.u16(offset + 4),
                dx: reader.i16(offset + 6),
                dy: reader.i16(offset + 8),
                steps: Array.from({ length: count }, (_, index) => {
                    const frame = offset + 10 + index * 8;
                    return {
                        dx: reader.i16(frame),
                        dy: reader.i16(frame + 2),
                        sprite: reader.u16(frame + 4),
                    };
                }),
                spriteBank: reader.u8(offset + 10 + count * 8),
            });
        }
        return this.clips.get(offset);
    }
}
