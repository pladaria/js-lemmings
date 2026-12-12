import { BinaryReader } from "./binary.mjs";

const FIRST_CHARACTER = 32;
const CHARACTER_COUNT = 96;

/** CLASIC08.FGF stores proportional metrics followed by fixed-size monochrome glyph slots. */
export function readFgfFont(input) {
    const reader = new BinaryReader(input, "Chronicles FGF font");
    const rowBytes = reader.u8(0),
        maxHeight = reader.u8(1),
        stride = rowBytes * maxHeight,
        dataStart = 2 + CHARACTER_COUNT * 2;
    if (!rowBytes || !maxHeight || reader.bytes.length !== dataStart + stride * CHARACTER_COUNT)
        throw new RangeError("Invalid Chronicles FGF font length");
    const glyphs = Array.from({ length: CHARACTER_COUNT }, (_, index) => {
        const width = reader.u8(2 + index),
            height = reader.u8(2 + CHARACTER_COUNT + index),
            bytes = reader.slice(dataStart + index * stride, stride);
        if (!width || width > rowBytes * 8 || !height || height > maxHeight)
            throw new RangeError("Invalid Chronicles FGF glyph dimensions");
        return { width, height, rowBytes: Math.ceil(width / 8), bytes };
    });
    // Original 9255 finds the baseline by scanning blank bottom rows of uppercase A.
    const capitalA = glyphs["A".charCodeAt(0) - FIRST_CHARACTER];
    let baseline = 0;
    for (let row = capitalA.height - 1; row >= 0; row--) {
        if (capitalA.bytes.subarray(row * rowBytes, (row + 1) * rowBytes).some(Boolean)) break;
        baseline++;
    }
    return { firstCharacter: FIRST_CHARACTER, rowBytes, maxHeight, baseline, glyphs };
}
