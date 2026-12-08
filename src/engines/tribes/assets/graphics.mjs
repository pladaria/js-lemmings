import { BinaryReader } from "./binary.mjs";
import { findChunk } from "./iff.mjs";

/** Unchained VGA stores one complete plane for each X modulo four. */
export function decodePlanarPixels(bytes, width, height) {
    if (width % 4 || bytes.length !== width * height)
        throw new RangeError("Invalid Tribes planar bitmap dimensions");
    const pixels = new Uint8Array(bytes.length);
    const planeLength = pixels.length / 4;
    for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++)
            pixels[y * width + x] = bytes[(x & 3) * planeLength + y * (width / 4) + (x >> 2)];
    return { width, height, pixels };
}

/** VGA:2a09 literal/transparent nibble runs, with an explicit opacity mask. */
export function decodeSpriteShape(bytes, offset = 0) {
    const header = new BinaryReader(bytes, offset);
    const width = header.u16();
    const height = header.u16();
    if (!width || !height || width > 1024 || height > 1024)
        throw new RangeError("Invalid Tribes sprite dimensions");
    const offsets = Array.from({ length: 4 }, () => header.u16());
    const pixels = new Uint8Array(width * height);
    const mask = new Uint8Array(pixels.length);
    for (let plane = 0; plane < 4; plane++) {
        const input = new BinaryReader(bytes, offsets[plane]);
        let row = 0;
        let column = 0;
        while (true) {
            const pair = input.u8();
            if (pair === 0xff) break;
            for (const run of [pair >> 4, pair & 15]) {
                if (!run) {
                    row++;
                    column = 0;
                    break;
                }
                if (row >= height) throw new RangeError("Sprite run exceeds its height");
                const count = run & 7;
                for (let i = 0; i < count; i++) {
                    const x = plane + column++ * 4;
                    const color = run & 8 ? 0 : input.u8();
                    if (x >= width) {
                        if (!(run & 8) && color !== 0)
                            throw new RangeError("Opaque sprite run exceeds its width");
                        continue;
                    }
                    if (!(run & 8)) {
                        pixels[row * width + x] = color;
                        mask[row * width + x] = 1;
                    }
                }
            }
        }
    }
    return { width, height, pixels, mask };
}

function readSizedRecords(bytes) {
    const input = new BinaryReader(bytes);
    const count = input.u16();
    const records = [];
    let offset = 0;
    for (let i = 0; i < count; i++) {
        const payload = input.take(input.u16());
        records.push({ offset, bytes: payload });
        offset += payload.length;
    }
    if (input.end - input.position === 1 && input.bytes[input.position] === 0) input.u8();
    if (input.position !== input.end) throw new RangeError("Trailing Tribes graphics records");
    return records;
}

/** L2SS/L2SF/L2SA/L2SI describe shapes, anchor points and animation frame lists. */
export function readSpriteBank(form, { frontend = false } = {}) {
    const records = readSizedRecords(findChunk(form, "L2SS"));
    const shapeBytes = new Uint8Array(
        records.reduce((sum, record) => sum + record.bytes.length, 0),
    );
    for (const record of records) shapeBytes.set(record.bytes, record.offset);
    const shapes = new Map();
    for (const record of records) {
        const offset = frontend ? record.offset / 16 : record.offset;
        if (!Number.isInteger(offset)) throw new RangeError("Unaligned frontend sprite");
        shapes.set(
            offset,
            decodeSpriteShape(frontend ? record.bytes : shapeBytes, frontend ? 0 : record.offset),
        );
    }
    const frameInput = new BinaryReader(findChunk(form, "L2SF"));
    const frameCount = frameInput.u16();
    const frames = new Map();
    for (let index = 0; index < frameCount; index++) {
        const x = frameInput.i16();
        const y = frameInput.i16();
        const shapeOffset = frameInput.u16();
        const shape = shapes.get(shapeOffset);
        if (!shape) throw new RangeError(`Missing sprite shape ${shapeOffset}`);
        frames.set(index * 6, { x, y, shape });
    }
    if (frameInput.position !== frameInput.end) throw new RangeError("Invalid L2SF frame count");
    const animationBytes = findChunk(form, "L2SA");
    const indexInput = new BinaryReader(findChunk(form, "L2SI"));
    const count = indexInput.u16();
    const animations = [];
    for (let index = 0; index < count; index++) {
        const input = new BinaryReader(animationBytes, 2 + indexInput.u16());
        const frameCount = input.u16();
        animations.push(
            Array.from({ length: frameCount }, () => {
                const offset = input.u16();
                const frame = frames.get(offset);
                if (!frame) throw new RangeError(`Missing animation frame ${offset}`);
                return frame;
            }),
        );
    }
    return { shapes, frames, animations };
}

/** Each LMxx chunk is one animation with frame/shape offsets relative to that chunk. */
export function readLemmingAnimations(form) {
    const animations = new Map();
    for (const { id, bytes } of form.chunks) {
        if (!/^LM[0-9A-F]{2}$/.test(id)) throw new Error(`Unknown lemming animation ${id}`);
        const input = new BinaryReader(bytes);
        const count = input.u16();
        const offsets = Array.from({ length: count }, () => input.u16());
        const frames = offsets.map((offset) => {
            const frame = new BinaryReader(bytes, offset);
            const x = frame.i16();
            const y = frame.i16();
            return { x, y, shape: decodeSpriteShape(bytes, frame.u16()) };
        });
        animations.set(Number.parseInt(id.slice(2), 16), frames);
    }
    return animations;
}

export function readFrontendPalettes(form) {
    const records = readIndexedRecords(form, "L2PD", "L2PI");
    for (const bytes of records)
        if (!bytes.length || bytes.length > 768 || bytes.length % 3)
            throw new RangeError("Invalid frontend palette record");
    // Some scenes replace only 32 colors. Preserve targets above 63: GAL fades the raw bytes
    // and the physical DAC uses their low six bits, including the original overshoot effects.
    return records;
}

export function readFrontendTexts(form) {
    return readIndexedRecords(form, "L2TM", "L2TI");
}

function readIndexedRecords(form, dataId, indexId) {
    const records = new Map(
        readSizedRecords(findChunk(form, dataId)).map(({ offset, bytes }) => [offset, bytes]),
    );
    const input = new BinaryReader(findChunk(form, indexId));
    const result = Array.from({ length: input.u16() }, () => {
        const offset = input.u16();
        const record = records.get(offset);
        if (!record) throw new RangeError(`Missing ${dataId} record ${offset}`);
        return record;
    });
    if (input.position !== input.end) throw new RangeError(`Invalid ${indexId} record count`);
    return result;
}

export function readTerrainBlocks(form) {
    const input = new BinaryReader(findChunk(form, "L2BL"));
    const count = input.u16();
    const blocks = Array.from({ length: count }, () => decodePlanarPixels(input.take(128), 16, 8));
    if (input.position !== input.end) throw new RangeError("Invalid L2BL block count");
    return blocks;
}
