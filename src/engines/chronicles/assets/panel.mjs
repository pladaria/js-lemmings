import { BinaryReader } from "./binary.mjs";
import { readPlanarBitmap } from "./graphics.mjs";

/** Resident 1214 reads palette literals plus row, byte-column and VGA-plane selectors. */
function decodePanelDelta(bytes) {
    let plane = null,
        row = null,
        column = null,
        width = 0,
        height = 0;
    const pixels = [];
    for (const command of bytes) {
        if (command & 128) row = command & 127;
        else if (command & 64) column = command & 63;
        else if (command & 32) {
            plane = command & 31;
            if (plane > 3) throw new RangeError("Invalid Chronicles panel plane");
        } else {
            if (plane === null || row === null || column === null)
                throw new Error("Incomplete Chronicles panel pixel address");
            const x = column++ * 4 + plane;
            pixels.push({ x, y: row, color: command });
            width = Math.max(width, x + 1);
            height = Math.max(height, row + 1);
        }
    }
    const frame = {
        width,
        height,
        pixels: new Uint8Array(width * height),
        mask: new Uint8Array(width * height),
    };
    for (const pixel of pixels) {
        const offset = pixel.y * width + pixel.x;
        frame.pixels[offset] = pixel.color;
        frame.mask[offset] = 1;
    }
    return frame;
}

/** TPANL combines command deltas and planar pictures; callers select the original format. */
export function readPanelBank(index, data) {
    const sizes = new BinaryReader(index, "Chronicles panel index");
    const source = new BinaryReader(data, "Chronicles panel graphics");
    if (sizes.bytes.length % 2) throw new RangeError("Invalid Chronicles panel index");
    const frames = [];
    const deltas = new Map();
    let position = 0;
    for (let at = 0; at < sizes.bytes.length; at += 2) {
        const bytes = source.slice(position, sizes.u16(at));
        position += bytes.length;
        frames.push(bytes);
    }
    if (position !== source.bytes.length) throw new RangeError("Unindexed Chronicles panel data");
    return {
        frames,
        delta(id) {
            if (!frames[id]) throw new RangeError(`Unknown Chronicles panel delta ${id}`);
            if (!deltas.has(id)) deltas.set(id, decodePanelDelta(frames[id]));
            return deltas.get(id);
        },
        picture(id, width, height, { transparent = 0 } = {}) {
            if (!frames[id]) throw new RangeError(`Unknown Chronicles panel picture ${id}`);
            return readPlanarBitmap(frames[id], width, height, { transparent });
        },
    };
}
