// SPDX-License-Identifier: GPL-3.0-or-later
// Format handling adapted from lem3edit (GPL-2.0-or-later):
// Copyright (C) 2008-2009 Carl Reinke; Copyright (C) 2017-2018 Kieran Millar.
// This native JavaScript adaptation is distributed under GPL-3.0-or-later; see LICENSE.
import { BinaryReader } from "./binary.mjs";

function bitmap(width, height) {
    if (
        !Number.isInteger(width) ||
        !Number.isInteger(height) ||
        width < 1 ||
        height < 1 ||
        width * height > 2 ** 24
    )
        throw new RangeError("Invalid Chronicles bitmap dimensions");
    return {
        width,
        height,
        pixels: new Uint8Array(width * height),
        mask: new Uint8Array(width * height),
    };
}

/** One byte per VGA pixel, stored as four complete X-modulo-four planes. */
export function readPlanarBitmap(input, width, height, { transparent = null } = {}) {
    const reader = new BinaryReader(input, "Chronicles planar bitmap");
    if (width % 4 || reader.bytes.length !== width * height)
        throw new RangeError("Invalid Chronicles planar bitmap length");
    const image = bitmap(width, height),
        planeLength = image.pixels.length / 4;
    for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
            const color = reader.u8((x & 3) * planeLength + y * (width / 4) + (x >>> 2));
            image.pixels[y * width + x] = color;
            image.mask[y * width + x] = transparent === null || color !== transparent ? 1 : 0;
        }
    return image;
}

/** DIN supplies the byte length of each bottom-up, linear indexed DEL picture. */
export function readDelBank(index, data) {
    const sizes = new BinaryReader(index, "Chronicles DIN index");
    const source = new BinaryReader(data, "Chronicles DEL bank");
    if (sizes.bytes.length % 2) throw new RangeError("Invalid DIN index length");
    const frames = [];
    let position = 0;
    for (let at = 0; at < sizes.bytes.length; at += 2) {
        const size = sizes.u16(at);
        frames.push(source.slice(position, size));
        position += size;
    }
    if (position !== source.bytes.length) throw new RangeError("Unindexed DEL picture data");
    return {
        frames,
        picture(index, width, height) {
            const bytes = frames[index];
            if (!bytes || bytes.length !== width * height)
                throw new RangeError("Invalid DEL picture size");
            const image = bitmap(width, height);
            for (let y = 0; y < height; y++)
                for (let x = 0; x < width; x++) {
                    const color = bytes[(height - y - 1) * width + x];
                    image.pixels[y * width + x] = color;
                    image.mask[y * width + x] = color !== 0 ? 1 : 0;
                }
            return image;
        },
    };
}

/** CMP: four planes, packed pairs of literal/skip/line commands; FF ends a plane. */
export function readCmpBank(index, data) {
    const entries = new BinaryReader(index, "Chronicles IND index");
    const source = new BinaryReader(data, "Chronicles CMP bank");
    if (entries.bytes.length % 6) throw new RangeError("Invalid IND index length");
    const animations = [];
    let position = 0;
    for (let at = 0; at < entries.bytes.length; at += 6) {
        const width = entries.u16(at),
            height = entries.u16(at + 2),
            count = entries.u16(at + 4);
        const frames = [];
        for (let frame = 0; frame < count; frame++) {
            const image = bitmap(width, height);
            for (let plane = 0; plane < 4; plane++) {
                let column = 0,
                    row = 0;
                while (true) {
                    const pair = source.u8(position++);
                    if (pair === 255) break;
                    if (!pair) {
                        column = 0;
                        row++;
                        continue;
                    }
                    for (const command of [pair >>> 4, pair & 15]) {
                        if (!command) {
                            column = 0;
                            row++;
                        } else if (command <= 8)
                            for (let pixel = 0; pixel < command; pixel++) {
                                const color = source.u8(position++),
                                    x = plane + column++ * 4;
                                if (x >= width || row >= height)
                                    throw new RangeError(
                                        "CMP pixel lies outside its declared frame",
                                    );
                                image.pixels[row * width + x] = color;
                                image.mask[row * width + x] = 1;
                            }
                        else if (command < 15) column += command - 8;
                        else throw new Error("Reserved CMP nibble command");
                    }
                }
            }
            frames.push(image);
        }
        animations.push({ width, height, frames });
    }
    if (position !== source.bytes.length) throw new RangeError("Unindexed CMP frame data");
    return animations;
}

/** VGA DAC writes keep only the low six bits, even when original PAL bytes have high bits set. */
export function readDacPalette(input) {
    const reader = new BinaryReader(input, "Chronicles VGA palette");
    if (reader.bytes.length % 3) throw new RangeError("Invalid RGB palette length");
    return Array.from({ length: reader.bytes.length / 3 }, (_, color) =>
        Array.from(reader.slice(color * 3, 3), (component) =>
            Math.round(((component & 63) * 255) / 63),
        ),
    );
}

/** Decode the original 8-bit, single-plane PCX screens, retaining their embedded palette. */
export function readPcx(input) {
    const reader = new BinaryReader(input, "Chronicles PCX");
    reader.require(0, 128);
    if (reader.u8(0) !== 10 || reader.u8(2) !== 1 || reader.u8(3) !== 8 || reader.u8(65) !== 1)
        throw new Error("Unsupported Chronicles PCX encoding");
    const width = reader.u16(8) - reader.u16(4) + 1,
        height = reader.u16(10) - reader.u16(6) + 1;
    const stride = reader.u16(66),
        image = bitmap(width, height);
    if (stride < width) throw new RangeError("PCX scanline shorter than its image");
    const paletteOffset = reader.bytes.length - 769;
    if (reader.u8(paletteOffset) !== 12) throw new Error("Missing PCX 256-color palette");
    let position = 128,
        decoded = 0;
    while (decoded < stride * height) {
        if (position >= paletteOffset) throw new RangeError("Truncated PCX scanline data");
        const byte = reader.u8(position++),
            count = byte >= 192 ? byte & 63 : 1;
        const color = byte >= 192 ? reader.u8(position++) : byte;
        if (!count || decoded + count > stride * height || position > paletteOffset)
            throw new RangeError("Invalid PCX run length");
        for (let pixel = 0; pixel < count; pixel++, decoded++) {
            const x = decoded % stride,
                y = Math.floor(decoded / stride);
            if (x < width) image.pixels[y * width + x] = color;
        }
    }
    image.mask.fill(1);
    const palette = Array.from({ length: 256 }, (_, color) =>
        Array.from(reader.slice(paletteOffset + 1 + color * 3, 3)),
    );
    return { ...image, palette, paletteBits: 8 };
}
