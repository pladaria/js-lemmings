import { BinaryReader } from "./binary.mjs";
import { decodePlanarPixels } from "./graphics.mjs";

/** VGA:29bb. Panel/icon frames omit dimensions and terminate each of their four run streams. */
export function readInterfaceSprites(bytes, base = 0) {
    const input = new BinaryReader(bytes, base);
    const count = input.u16() / 2;
    if (!Number.isInteger(count) || count < 1 || count > 256)
        throw new RangeError("Invalid interface sprite index");
    input.position = base;
    return Array.from({ length: count }, () => {
        const header = new BinaryReader(bytes, base + input.u16());
        const x = header.i16();
        const y = header.i16();
        const offsets = Array.from({ length: 4 }, () => base + header.u16());
        const points = [];
        let width = 0;
        let height = 0;
        for (let plane = 0; plane < 4; plane++) {
            const runs = new BinaryReader(bytes, offsets[plane]);
            let row = 0;
            let column = 0;
            while (true) {
                const pair = runs.u8();
                if (pair === 255) break;
                for (const run of [pair >> 4, pair & 15]) {
                    if (run === 0) {
                        height = Math.max(height, ++row);
                        column = 0;
                        break;
                    }
                    for (let index = 0; index < (run & 7); index++) {
                        const px = plane + column++ * 4;
                        width = Math.max(width, px + 1);
                        height = Math.max(height, row + 1);
                        if (!(run & 8)) points.push([px, row, runs.u8()]);
                    }
                }
            }
        }
        const pixels = new Uint8Array(width * height);
        const mask = new Uint8Array(pixels.length);
        for (const [px, py, color] of points) {
            pixels[py * width + px] = color;
            mask[py * width + px] = 1;
        }
        return { x, y, shape: { width, height, pixels, mask } };
    });
}

/** Original panel tiles, eight-pixel gameplay font and larger frontend font are separate assets. */
export function readTribesInterface({ panel, icons, pointer, font }) {
    if (panel.length !== 10274 || pointer.length !== 4608 || font.length !== 17952)
        throw new RangeError("Invalid Tribes interface asset size");
    return {
        skillBackground: decodePlanarPixels(panel.subarray(0, 960), 32, 30),
        commandBackground: decodePlanarPixels(panel.subarray(960, 1600), 32, 20),
        counterBackground: decodePlanarPixels(panel.subarray(0x1500, 0x1590), 16, 9),
        counters: readInterfaceSprites(panel, 0x1590),
        icons: readInterfaceSprites(icons),
        pointers: Array.from({ length: 18 }, (_, index) =>
            decodePlanarPixels(pointer.subarray(index * 256, (index + 1) * 256), 16, 16),
        ),
        smallFont: Array.from({ length: 59 }, (_, index) =>
            decodePlanarPixels(panel.subarray(1600 + index * 64, 1664 + index * 64), 8, 8),
        ),
        font: Array.from({ length: 102 }, (_, index) =>
            decodePlanarPixels(font.subarray(index * 176, (index + 1) * 176), 16, 11),
        ),
    };
}
