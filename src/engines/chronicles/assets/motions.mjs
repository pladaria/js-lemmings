import { BinaryReader } from "./binary.mjs";

const MOTION_HEADER_BYTES = 10;
const MOTION_STEP_BYTES = 8;

/** Original motion records are animation data, with relative positions and sprite frame IDs. */
export class ChroniclesMotions {
    constructor(input) {
        this.reader = new BinaryReader(input, "Chronicles motion data");
        this.clips = new Map();
        this.effectClips = new Map();
    }

    clip(offset) {
        if (!this.clips.has(offset)) {
            const reader = this.reader,
                count = reader.u16(offset);
            // Rendering reads the first six bytes of each eight-byte step slot. A few original
            // clips omit the final unused word and overlap it with the following clip's header.
            const stepBytes = count ? (count - 1) * MOTION_STEP_BYTES + 6 : 0;
            reader.require(offset, MOTION_HEADER_BYTES + stepBytes);
            this.clips.set(offset, {
                category: reader.u16(offset + 2) & 255,
                height: reader.u16(offset + 4),
                dx: reader.i16(offset + 6),
                dy: reader.i16(offset + 8),
                steps: Array.from({ length: count }, (_, index) => {
                    const position = offset + MOTION_HEADER_BYTES + index * MOTION_STEP_BYTES;
                    return {
                        dx: reader.i16(position),
                        dy: reader.i16(position + 2),
                        sprite: reader.u16(position + 4),
                    };
                }),
            });
        }
        return this.clips.get(offset);
    }

    /** Secondary effects use a six-byte size header, rather than a lemming motion header. */
    effectClip(offset) {
        if (!this.effectClips.has(offset)) {
            const reader = this.reader;
            const count = reader.u16(offset);
            const headerBytes = 6;
            reader.require(offset, headerBytes + count * MOTION_STEP_BYTES + 1);
            this.effectClips.set(offset, {
                offset,
                width: reader.u16(offset + 4),
                height: reader.u16(offset + 2),
                steps: Array.from({ length: count }, (_, index) => {
                    const position = offset + headerBytes + index * MOTION_STEP_BYTES;
                    return {
                        dx: reader.i16(position),
                        dy: reader.i16(position + 2),
                        sprite: reader.u16(position + 4),
                    };
                }),
                finalFlag: reader.u8(offset + headerBytes + count * MOTION_STEP_BYTES),
            });
        }
        return this.effectClips.get(offset);
    }
}
