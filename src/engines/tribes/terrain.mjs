import { CellFlags } from "./map-flags.mjs";

/** Mutable indexed terrain, with separate opacity/collision and original map-cell metadata. */
export class TribesTerrain {
    constructor(level, style) {
        this.width = level.dimensions.width;
        this.height = level.dimensions.height;
        this.columns = this.width / 16;
        this.pixels = new Uint8Array(this.width * this.height);
        this.solid = new Uint8Array(this.pixels.length);
        this.cells = level.cells.map((cell) => ({ ...cell }));
        for (let index = 0; index < this.columns * (this.height / 8); index++) {
            const cell = this.cells[index];
            const block = style.blocks[cell.block];
            if (!block) throw new RangeError(`Missing map block ${cell.block}`);
            this.writeBlock(
                (index % this.columns) * 16,
                Math.floor(index / this.columns) * 8,
                block,
                !(cell.flags & CellFlags.SCENERY),
            );
        }
        this.captureBackground();
    }
    index(x, y) {
        return Number.isInteger(x) &&
            Number.isInteger(y) &&
            x >= 0 &&
            y >= 0 &&
            x < this.width &&
            y < this.height
            ? y * this.width + x
            : -1;
    }
    has(x, y) {
        const index = this.index(x, y);
        return index >= 0 && this.solid[index] !== 0;
    }
    cellAt(x, y) {
        if (this.index(x, y) < 0) return null;
        return this.cells[Math.floor(y / 8) * this.columns + Math.floor(x / 16)];
    }
    writeBlock(x, y, block, solid) {
        // Object placements address map cells, discarding the sub-cell position.
        x = Math.floor(x / 16) * 16;
        y = Math.floor(y / 8) * 8;
        for (let row = 0; row < 8; row++)
            for (let column = 0; column < 16; column++) {
                const index = this.index(x + column, y + row);
                if (index < 0) continue;
                const color = block.pixels[row * 16 + column];
                this.pixels[index] = color;
                this.solid[index] = solid && color !== 0 ? 1 : 0;
            }
    }

    refreshCollision(x, y) {
        const cell = this.cellAt(x, y);
        if (!cell) return;
        x = Math.floor(x / 16) * 16;
        y = Math.floor(y / 8) * 8;
        for (let row = 0; row < 8; row++)
            for (let column = 0; column < 16; column++) {
                const index = this.index(x + column, y + row);
                this.solid[index] =
                    !(cell.flags & CellFlags.SCENERY) && this.pixels[index] !== 0 ? 1 : 0;
            }
    }

    captureBackground() {
        // The DOS map has a second copy for scenery restored after destructive masks.
        this.background = this.pixels.slice();
    }

    /** VGA:0a04. Single deposited pixels set collision even in a decorative map cell. */
    depositPixel(x, y, color) {
        const index = this.index(x, y);
        if (index < 0) return;
        this.pixels[index] = color;
        this.solid[index] = 1;
    }

    /** VGA:0c15/116e: shape opacity controls both construction and destruction. */
    editFrame(frame, x, y, { erase = false } = {}) {
        x += frame.x;
        y += frame.y;
        const { shape } = frame;
        for (let row = 0; row < shape.height; row++)
            for (let column = 0; column < shape.width; column++) {
                const source = row * shape.width + column;
                if (!shape.mask[source]) continue;
                const index = this.index(x + column, y + row);
                if (index < 0) continue;
                const cell = this.cellAt(x + column, y + row);
                const steel = (cell.flags & CellFlags.STEEL) !== 0;
                if (erase) {
                    if (steel && cell.block !== 0) continue;
                    this.pixels[index] =
                        cell.flags & CellFlags.SCENERY ? this.background[index] : 0;
                    this.solid[index] = 0;
                } else {
                    // VGA:0ffe protects steel graphics; 0f1a still updates the collision mask.
                    if (!steel) this.pixels[index] = shape.pixels[source];
                    this.solid[index] = 1;
                }
            }
        if (erase) this.restoreSteelCollision(x, y, shape.width, shape.height);
    }

    restoreSteelCollision(x, y, width, height) {
        // VGA:135b restores complete protected cells in the mask's bounding rectangle.
        for (let top = Math.floor(y / 8) * 8; top < y + height; top += 8)
            for (let left = Math.floor(x / 16) * 16; left < x + width; left += 16) {
                const cell = this.cellAt(left, top);
                if (!cell || !(cell.flags & CellFlags.STEEL) || cell.block === 0) continue;
                for (let row = 0; row < 8; row++)
                    this.solid.fill(
                        1,
                        (top + row) * this.width + left,
                        (top + row) * this.width + left + 16,
                    );
            }
    }
}
