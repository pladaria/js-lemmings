import { bitmap } from "./bitmap.mjs";
/** The sprite stream is sequential. Counts and dimensions come from 0000:59bb. */
export function readAnimations(data, palette) {
    const layout = [
        ["walking", 18, 10, 2],
        ["jumping", 16, 14, 3],
        ["climbing", 16, 12, 2],
        ["drowning", 16, 10, 2],
        ["hoisting", 16, 12, 2],
        ["building", 32, 13, 3],
        ["bashing", 64, 10, 3],
        ["mining", 48, 13, 3],
        ["falling", 8, 10, 2],
        ["floating", 16, 16, 3],
        ["splatting", 16, 10, 2],
        ["exiting", 8, 13, 2],
        ["frying", 14, 14, 4],
        ["blocking", 16, 10, 2],
        ["gesturing", 32, 10, 2],
        ["exploding", 1, 32, 3],
    ];
    let offset = 0;
    const animations = {};
    for (const [name, count, height, planes] of layout) {
        const width = name === "exploding" ? 32 : 16,
            size = ((width * height) / 8) * planes;
        animations[name] = Array.from({ length: count }, (_, i) =>
            bitmap(data, width, height, planes, offset + i * size, palette, null, true),
        );
        offset += count * size;
    }
    animations.shrugging = animations.gesturing.slice(0, 16);
    animations.ohno = animations.gesturing.slice(16);
    if (offset !== data.length) throw new Error("Unexpected sprite stream size");
    return animations;
}
export function readTerrainMasks(data) {
    let offset = 0;
    const masks = {};
    for (const [name, count, height] of [
        ["bashing", 8, 10],
        ["mining", 4, 13],
        ["exploding", 1, 22],
    ]) {
        masks[name] = Array.from({ length: count }, () => {
            const pixels = new Uint8Array(16 * height);
            for (let i = 0; i < pixels.length; i++)
                pixels[i] = (data[offset + (i >>> 3)] >>> (7 - (i & 7))) & 1;
            offset += height * 2;
            return { width: 16, height, pixels };
        });
    }
    return masks;
}
