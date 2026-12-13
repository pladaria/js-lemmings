// SPDX-License-Identifier: GPL-3.0-or-later
// Format handling adapted from lem3edit (GPL-2.0-or-later):
// Copyright (C) 2008-2009 Carl Reinke; Copyright (C) 2017-2018 Kieran Millar.
// This native JavaScript adaptation is distributed under GPL-3.0-or-later; see LICENSE.
import { BinaryReader } from "./binary.mjs";
import { readPlanarBitmap } from "./graphics.mjs";

const OBJECT_RECORD_BYTES = 15;

/** Original 8x2 pixel blocks and FRL frame lists; object behaviors are separate engine rules. */
export function readStyleObjects(definitions, fragments, graphics) {
    const records = new BinaryReader(definitions, "Chronicles OBJ definitions");
    const frames = new BinaryReader(fragments, "Chronicles FRL frames");
    const blocks = new BinaryReader(graphics, "Chronicles BLK graphics");
    if (records.bytes.length % OBJECT_RECORD_BYTES || blocks.bytes.length % 16)
        throw new RangeError("Invalid Chronicles style bank length");
    const definitionsById = new Map(),
        frameCache = new Map(),
        collisionCache = new Map(),
        blockCache = new Map();
    for (let offset = 0; offset < records.bytes.length; offset += OBJECT_RECORD_BYTES) {
        const definition = {
            id: records.u16(offset),
            flags: records.u16(offset + 2),
            frameTableOffset: records.u16(offset + 4),
            collisionOffset: records.u16(offset + 6),
            widthCells: records.u8(offset + 8),
            heightCells: records.u8(offset + 9),
            frameCount: records.u8(offset + 10),
            initialFrame: records.u8(offset + 11),
            animationTiming: records.u16(offset + 12),
            effectSet: records.u8(offset + 14),
            metadata: [
                records.u16(offset + 2),
                records.u16(offset + 6),
                records.u16(offset + 11),
                records.u16(offset + 13),
            ],
        };
        if (definitionsById.has(definition.id))
            throw new Error(`Duplicate object ID ${definition.id}`);
        definitionsById.set(definition.id, definition);
    }
    function block(id) {
        if (!blockCache.has(id))
            blockCache.set(id, readPlanarBitmap(blocks.slice(id * 16, 16), 8, 2));
        return blockCache.get(id);
    }
    function cellsAt(position, width, height, empty, graphics = false, onCell = null) {
        const type = frames.u8(position),
            count = frames.u16(position + 1);
        position = type === 0 ? frames.u16(position + 3) : position + 3;
        if (type !== 0 && type !== 1) throw new Error(`Unknown FRL frame type ${type}`);
        const cells = new Uint16Array(width * height).fill(empty);
        for (let index = 0; index < count; index++) {
            const x = type === 0 ? frames.u8(position++) : index % width;
            const y = type === 0 ? frames.u8(position++) : Math.floor(index / width);
            const value = frames.u16(position);
            position += 2;
            if (x >= width || y >= height) throw new RangeError("FRL cell exceeds object bounds");
            // Resident 4b26 skips zero blocks in dense graphics. Sparse entries at 4d84 are
            // explicit: block zero paints black there. Collision words retain their own zeros.
            if (graphics && type === 1 && value === 0) continue;
            cells[y * width + x] = value;
            onCell?.(x, y, value);
        }
        return cells;
    }
    function frame(id, index = 0) {
        const definition = definitionsById.get(id);
        if (!definition || index < 0 || index >= definition.frameCount)
            throw new RangeError(`Unknown object frame ${id}:${index}`);
        const key = `${id}:${index}`;
        if (frameCache.has(key)) return frameCache.get(key);
        const { widthCells, heightCells } = definition;
        if (!widthCells || !heightCells) throw new Error(`Empty object geometry for ${id}`);
        const position = frames.u16(definition.frameTableOffset + index * 2);
        const width = widthCells * 8,
            height = heightCells * 2;
        const image = {
            width,
            height,
            pixels: new Uint8Array(width * height),
            mask: new Uint8Array(width * height),
        };
        const cells = cellsAt(position, widthCells, heightCells, 65535, true);
        for (let cell = 0; cell < cells.length; cell++) {
            if (cells[cell] === 65535) continue;
            const tile = block(cells[cell]),
                x = (cell % widthCells) * 8,
                y = Math.floor(cell / widthCells) * 2;
            for (let row = 0; row < 2; row++)
                for (let col = 0; col < 8; col++) {
                    const destination = (y + row) * width + x + col;
                    image.pixels[destination] = tile.pixels[row * 8 + col];
                    image.mask[destination] = 1;
                }
        }
        const result = { ...image, cells };
        frameCache.set(key, result);
        return result;
    }
    /** Collision FRL words describe 8x2 regions; they are not graphics block IDs. */
    function collision(id) {
        const definition = definitionsById.get(id);
        if (!definition) throw new RangeError(`Unknown collision object ${id}`);
        if (!collisionCache.has(id)) {
            const { widthCells: width, heightCells: height, flags, collisionOffset } = definition;
            const markers = [];
            const marker = (x, y, value) => {
                if (value & 0x0400) markers.push({ x, y, flags: value });
            };
            const cells = collisionOffset
                ? cellsAt(collisionOffset, width, height, 0, false, marker)
                : new Uint16Array(width * height).fill(flags);
            if (!collisionOffset && flags & 0x0400)
                for (let y = 0; y < height; y++)
                    for (let x = 0; x < width; x++) marker(x, y, flags);
            collisionCache.set(id, { width, height, cells, markers });
        }
        return collisionCache.get(id);
    }
    /** Resident 59e0 falls back to frame zero when the current frame has no block here. */
    function backgroundBlock(id, index, column, row) {
        const definition = definitionsById.get(id);
        if (
            !definition ||
            column < 0 ||
            column >= definition.widthCells ||
            row < 0 ||
            row >= definition.heightCells
        )
            return 0;
        const cell = row * definition.widthCells + column;
        const current = frame(id, index).cells[cell];
        if (current && current !== 65535) return current;
        const base = index ? frame(id).cells[cell] : 0;
        return base === 65535 ? 0 : base;
    }
    return {
        definitions: definitionsById,
        frame,
        collision,
        block,
        backgroundBlock,
        blockCount: blocks.bytes.length / 16,
    };
}
