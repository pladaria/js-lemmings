import { WEASEL } from "../actions.mjs";
import { Reader } from "./reader.mjs";
import { unpackBitmap } from "./bitmap.mjs";

export const SHEET_SIZE = 256;
export const SHEET_COLUMNS = 6;

const decoder = new TextDecoder();

export function readAnimations(bytes, sheetCount, pieces = false) {
    const source = new Reader(bytes);
    const animations = {};
    const count = source.word();
    for (let i = 0; i < count; i++) {
        const frames = [];
        const frameCount = source.word();
        for (let j = 0; j < frameCount; j++) {
            const views = [];
            const angles = source.word();
            for (let k = 0; k < angles; k++) {
                const bottom = source.word(),
                    top = source.word();
                const left = source.word(),
                    right = source.word();
                source.position += 32; // Normalized coordinates duplicate the source rectangle.
                const origin = source.word(),
                    baseline = source.word();
                const width = source.word(),
                    height = source.word();
                const name = decoder.decode(source.block());
                const sheet = Number(/(\d+)$/.exec(name)?.[1]);
                if (
                    !Number.isInteger(sheet) ||
                    sheet >= sheetCount ||
                    right - left !== width ||
                    bottom - top !== height
                )
                    throw new Error("Invalid lemming sprite");
                views.push({ sheet, top, left, origin, baseline, width, height });
            }
            frames.push(views);
        }
        const name = decoder.decode(source.block());
        // 00468944 divides the unscaled clip length by the playback rate.
        const rate = source.double();
        if (!(rate > 0)) throw new Error("Invalid Revolution sprite rate");
        const duration = (frameCount * 0.06) / rate;
        // BITS.SPR has two clips named "arm", one in each group of four.
        animations[pieces ? i : name] = { duration, frames };
    }
    return animations;
}

// The countdown uses the small 4-bit digit strip. Keep it below the actor sheets
// so numbers and lemmings can be drawn together with a single texture binding.
export const DIGIT_WIDTH = 6;
export const DIGIT_HEIGHT = 8;
function readDigits(bytes, pixels, width, digitRow) {
    const bmp = unpackBitmap(bytes);
    const header = new DataView(bmp.buffer, bmp.byteOffset, bmp.byteLength);
    const start = header.getUint32(10, true);
    if (
        header.getUint16(28, true) !== 4 ||
        header.getUint32(18, true) !== 64 ||
        header.getUint32(22, true) !== 16 ||
        start + 512 > bmp.length
    )
        throw new RangeError("Invalid countdown font");
    for (let y = 0; y < DIGIT_HEIGHT; y++) {
        for (let x = 0; x < 60; x++) {
            const pair = bmp[start + (y + 5) * 32 + (x >> 1)];
            const index = x % 2 ? pair & 15 : pair >> 4;
            if (index)
                pixels.fill(
                    255,
                    ((digitRow + DIGIT_HEIGHT - 1 - y) * width + x) * 4,
                    ((digitRow + DIGIT_HEIGHT - 1 - y) * width + x + 1) * 4,
                );
        }
    }
}

export const actorFiles = ["lemmings.gz", "lemmings-water.gz", "lemmings-acid.gz", "rats.gz"];

export function readActors(bytes, species = 0) {
    const sheetCount = [24, 26, 26, 25][species];
    const transparent = [99, 221, 226, 167][species];
    const digitRow = Math.ceil(sheetCount / SHEET_COLUMNS) * SHEET_SIZE;
    const reader = new Reader(bytes);
    const rates = species === WEASEL ? new Uint8Array() : reader.block();
    const intervals = new DataView(rates.buffer, rates.byteOffset, rates.byteLength);
    const animations = readAnimations(reader.block(), sheetCount);
    const width = SHEET_COLUMNS * SHEET_SIZE;
    const height = digitRow + DIGIT_HEIGHT;
    const pixels = new Uint8Array(width * height * 4);
    if (species !== WEASEL) readDigits(reader.block(), pixels, width, digitRow);
    for (let sheet = 0; sheet < sheetCount; sheet++) {
        const bitmap = unpackBitmap(reader.block());
        const header = new DataView(bitmap.buffer, bitmap.byteOffset, bitmap.byteLength);
        const first = header.getUint32(10, true);
        const rows = header.getUint32(22, true);
        const columns = header.getUint32(18, true);
        if (
            header.getUint16(28, true) !== 8 ||
            columns > SHEET_SIZE ||
            columns % 4 ||
            rows > SHEET_SIZE ||
            first + rows * columns > bitmap.length
        )
            throw new RangeError("Invalid lemming sheet");
        const x = (sheet % SHEET_COLUMNS) * SHEET_SIZE;
        const y = Math.floor(sheet / SHEET_COLUMNS) * SHEET_SIZE;
        for (let row = 0; row < rows; row++) {
            let dst = ((y + row) * width + x) * 4;
            let src = first + (rows - 1 - row) * columns;
            for (let col = 0; col < columns; col++, dst += 4) {
                const index = bitmap[src++];
                if (index === transparent) continue;
                const color = 54 + 4 * index;
                pixels[dst] = bitmap[color + 2];
                pixels[dst + 1] = bitmap[color + 1];
                pixels[dst + 2] = bitmap[color];
                pixels[dst + 3] = 255;
            }
        }
    }
    const textures = readTextures(reader);
    return { intervals, animations, width, height, pixels, textures, digitRow };
}

// 004741fd selects the transparency mode from the file name, after the path.
export function usesBlackKey(name) {
    return name[name.lastIndexOf("/") + 1] === "_";
}

function readTextures(reader) {
    const textures = new Map();
    while (reader.position < reader.bytes.length) {
        const name = decoder.decode(reader.block());
        const bmp = unpackBitmap(reader.block());
        const header = new DataView(bmp.buffer, bmp.byteOffset, bmp.byteLength);
        const width = header.getUint32(18, true),
            height = header.getUint32(22, true);
        const start = header.getUint32(10, true);
        const stride = (width * 3 + 3) & ~3;
        if (header.getUint16(28, true) !== 24 || start + stride * height > bmp.length)
            throw new RangeError("Invalid model texture " + name);
        const blackKey = usesBlackKey(name);
        const alpha = name.includes("^") ? reader.block() : null;
        if (alpha && alpha.length !== width * height)
            throw new RangeError("Invalid model alpha map");
        const pixels = new Uint8Array(width * height * 4);
        // 00472db9 applies the top-down ALF after BitBlt has oriented the BMP.
        // Our UVs already account for bottom-up BMP rows, so flip only the mask.
        for (let row = 0; row < height; row++) {
            let src = start + row * stride;
            let dst = row * width * 4;
            const mask = (height - 1 - row) * width;
            for (let x = 0; x < width; x++, src += 3, dst += 4) {
                // 00472db9 tests for black after conversion to RGB555. Keep the
                // original eight-bit channels on the visible side of the cutout.
                if (blackKey && (bmp[src] | bmp[src + 1] | bmp[src + 2]) < 8) continue;
                pixels[dst] = bmp[src + 2];
                pixels[dst + 1] = bmp[src + 1];
                pixels[dst + 2] = bmp[src];
                pixels[dst + 3] = alpha?.[mask + x] ?? 255;
            }
        }
        textures.set(name, { width, height, pixels });
    }
    return textures;
}

export function readSceneryAssets(bytes) {
    const reader = new Reader(bytes);
    const effects = new Map();
    for (const name of ["fire", "bubbles", "smoke"]) {
        const clip = readAnimations(reader.block(), 1)[name];
        const bitmap = unpackBitmap(reader.block());
        const header = new DataView(bitmap.buffer, bitmap.byteOffset, bitmap.byteLength);
        const width = header.getUint32(18, true),
            height = header.getUint32(22, true);
        const offset = header.getUint32(10, true),
            bits = header.getUint16(28, true);
        if (
            !clip ||
            ![4, 24].includes(bits) ||
            offset + (width * height * bits) / 8 > bitmap.length
        )
            throw new RangeError("Invalid scenery effect " + name);
        const pixels = new Uint8Array(width * height * 4);
        for (let i = 0; i < width * height; i++) {
            const pair = bitmap[offset + (i >> 1)];
            const color = bits === 4 ? 54 + 4 * (i % 2 ? pair & 15 : pair >> 4) : offset + 3 * i;
            pixels.set([bitmap[color + 2], bitmap[color + 1], bitmap[color], 255], 4 * i);
        }
        effects.set(name, { width, height, pixels, clip });
    }
    const textures = readTextures(reader);
    // Untextured faces (e.g. the sky gradient) use only the vertex colors.
    textures.set("", { width: 1, height: 1, pixels: new Uint8Array([255, 255, 255, 255]) });
    return { textures, effects };
}

export function readImpact(bytes) {
    const reader = new Reader(bytes);
    const animations = readAnimations(reader.block(), 1, true);
    const bitmap = unpackBitmap(reader.block());
    const header = new DataView(bitmap.buffer, bitmap.byteOffset, bitmap.byteLength);
    const width = header.getUint32(18, true),
        height = header.getUint32(22, true);
    const first = header.getUint32(10, true);
    if (
        width !== 256 ||
        height !== 89 ||
        header.getUint16(28, true) !== 24 ||
        bitmap.length < first + width * height * 3
    )
        throw new Error("Invalid Revolution impact sheet");
    // Reserve a white texel below the sheet for the smaller tinted particles.
    const pixels = new Uint8Array(width * (height + 1) * 4);
    for (let row = 0; row < height; row++) {
        for (let x = 0; x < width; x++) {
            const offset = first + ((height - 1 - row) * width + x) * 3;
            const [b, g, r] = bitmap.subarray(offset, offset + 3);
            if (r === 64 && g === 64 && b === 64) continue;
            pixels.set([r, g, b, 255], (row * width + x) * 4);
        }
    }
    pixels.fill(255, width * height * 4);
    return { width, height: height + 1, pixels, animations };
}
