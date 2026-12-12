import { BinaryReader } from "../assets/binary.mjs";

/** Resident 6258: style SFX sets begin at four-byte offsets and end with a zero word. */
export class ChroniclesObjectCues {
    constructor(input) {
        this.reader = new BinaryReader(input, "Chronicles object sound cues");
    }

    cue(set, frame) {
        if (!set) return null;
        let position = set * 4;
        while (true) {
            const event = this.reader.u16(position);
            if (!event) return null;
            if ((event & 255) === frame) return event >>> 8;
            position += 2;
        }
    }
}
