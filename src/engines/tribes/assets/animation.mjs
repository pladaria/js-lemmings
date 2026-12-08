import { BinaryReader } from "./binary.mjs";
import { decodeResource } from "./compression.mjs";
import { decodePlanarPixels } from "./graphics.mjs";

const WIDTH = 320;
const HEIGHT = 200;
const PLANE_LENGTH = (WIDTH * HEIGHT) / 4;

/** VGA:4afb..4d3e. ARK.ANM starts with a full frame, followed by 99 deltas. */
export class ArkAnimation {
    constructor(bytes) {
        this.input = new BinaryReader(decodeResource(bytes));
        this.palette = this.input.take(768);
        if (this.palette.some((component) => component > 63))
            throw new RangeError("Invalid ARK VGA palette");
        this.planar = new Uint8Array(WIDTH * HEIGHT);
        this.frame = 0;
    }

    next() {
        if (this.frame === 100) return null;
        for (let plane = 0; plane < 4; plane++) this.decodePlane(plane * PLANE_LENGTH);
        this.frame++;
        if (this.frame === 100 && this.input.position !== this.input.end)
            throw new RangeError("Trailing ARK animation data");
        return decodePlanarPixels(this.planar, WIDTH, HEIGHT);
    }

    decodePlane(start) {
        let written = 0;
        while (written < PLANE_LENGTH) {
            const command = this.input.u8();
            let mode;
            let count;
            if (command === 0) {
                mode = "repeat";
                count = this.input.u8();
            } else if (command === 0x80) {
                const extended = this.input.u16();
                mode = extended < 0x8000 ? "skip" : extended < 0xc000 ? "literal" : "repeat";
                count = extended & (mode === "skip" ? 0x7fff : 0x3fff);
            } else {
                mode = command < 0x80 ? "literal" : "skip";
                count = command & 0x7f;
            }
            if (written + count > PLANE_LENGTH)
                throw new RangeError("ARK run exceeds its VGA plane");
            const offset = start + written;
            if (mode === "literal") this.planar.set(this.input.take(count), offset);
            else if (mode === "repeat") this.planar.fill(this.input.u8(), offset, offset + count);
            // A skipped run keeps the previous frame, or the initial cleared screen.
            written += count;
        }
    }
}
