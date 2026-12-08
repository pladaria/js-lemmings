import { BinaryReader } from "./binary.mjs";
import { findChunk } from "./iff.mjs";
import { readSpriteBank, readTerrainBlocks } from "./graphics.mjs";

/** Native block-animation and object definitions from L2BA/L2BI/L2BF/L2OB. */
export function readTribesStyle(form, defaultPalette) {
    if (form.type !== "L2VG") throw new Error(`Unknown Tribes style type ${form.type}`);
    const paletteInput = new BinaryReader(findChunk(form, "L2CL"));
    paletteInput.u16();
    const palette = Uint8Array.from(defaultPalette);
    const colors = paletteInput.take(paletteInput.end - paletteInput.position);
    if (colors.length > palette.length || colors.length % 3 || colors.some((value) => value > 63))
        throw new RangeError("Invalid Tribes terrain palette");
    palette.set(colors);
    const tileFrames = readBlockFrames(findChunk(form, "L2BF"));
    const animations = readBlockAnimations(form, tileFrames);
    const objects = readObjectDefinitions(findChunk(form, "L2OB"));
    const blocks = readTerrainBlocks(form);
    const smallInput = new BinaryReader(findChunk(form, "L2BS"));
    const smallCount = smallInput.u16();
    const smallBlocks = smallInput.take(smallCount * 2);
    if (smallCount !== blocks.length || smallInput.position !== smallInput.end)
        throw new RangeError("Invalid Tribes small-block count");
    for (const animation of animations)
        for (const frame of animation.frames)
            if (frame.some((block) => block >= blocks.length))
                throw new RangeError("Object animation references an absent terrain block");
    return { palette, blocks, smallBlocks, animations, objects, sprites: readSpriteBank(form) };
}

function readBlockFrames(bytes) {
    const input = new BinaryReader(bytes);
    const count = input.u16();
    const frames = new Map();
    let offset = 0;
    for (let i = 0; i < count; i++) {
        const length = input.u16();
        if (length % 2) throw new RangeError("Invalid block-frame byte length");
        const tiles = Array.from({ length: length / 2 }, () => input.u16());
        frames.set(offset, tiles);
        offset += length;
    }
    if (input.position !== input.end) throw new RangeError("Invalid block-frame count");
    return frames;
}

function readBlockAnimations(form, frames) {
    const bytes = findChunk(form, "L2BA");
    const indexInput = new BinaryReader(findChunk(form, "L2BI"));
    const count = indexInput.u16();
    return Array.from({ length: count }, () => {
        const input = new BinaryReader(bytes, 2 + indexInput.u16());
        const frameCount = input.u16();
        const width = input.u16();
        const height = input.u16();
        const animationFrames = Array.from({ length: frameCount }, () => {
            const offset = input.u16();
            const frame = frames.get(offset);
            if (!frame || frame.length !== width * height)
                throw new RangeError(`Invalid block animation frame ${offset}`);
            return frame;
        });
        return { width, height, frames: animationFrames };
    });
}

function readObjectDefinitions(bytes) {
    const input = new BinaryReader(bytes);
    const count = input.u16();
    const definitions = Array.from({ length: count }, () => {
        const partCount = input.u16();
        const type = input.u16();
        const parameters = Array.from({ length: 8 }, () => input.u16());
        const parts = Array.from({ length: partCount }, () => ({
            flags: input.u16(),
            x: input.i16(),
            y: input.i16(),
            attributes: (input.u8() << 8) | input.u8(),
            collision: (input.u8() << 8) | input.u8(),
            graphic: input.u16(),
        }));
        return { type, parameters, parts };
    });
    if (input.position !== input.end) throw new RangeError("Invalid object-definition count");
    return definitions;
}
