import { COLLISION_CELL_HEIGHT, COLLISION_CELL_WIDTH, CollisionField } from "./collision.mjs";
import { TerrainFade } from "./graphics/terrain-fade.mjs";

const MAX_QUEUED_REGIONS = 155;
const PENDING_REGION = 0x80;
const UPDATE_DELAY = 0x70;
const DELAY_STEP = 0x10;
const BLOCKING_OBJECT = 0x10000000;
const PENDING_TERRAIN = 0x08;
const TERRAIN_DELAY = 0x07;

/** Original terrain and blocker changes share a queue, but use separate per-cell countdowns. */
export class ChroniclesRegionUpdates {
    constructor(collisions, { unlimited = false, backgroundBlock = null, paintBlock = null } = {}) {
        this.collisions = collisions;
        this.unlimited = unlimited;
        this.pending = [];
        this.supportChanged = false;
        this.backgroundBlock = backgroundBlock;
        this.paintBlock = paintBlock;
    }

    setBlockerCell(column, row, active, { unlimited = this.unlimited } = {}) {
        if (!unlimited && this.pending.length >= MAX_QUEUED_REGIONS) return false;
        const map = this.collisions;
        if (column < 0 || column >= map.width || row < 0 || row >= map.height) return false;
        this.pending.push({ column, row, active });
        map.cells[row * map.width + column] |= PENDING_REGION | UPDATE_DELAY;
        return true;
    }

    /** Overlay 2:2780. A falsy block removes terrain; a block image places solid material. */
    setTerrainCell(column, row, block, { fade = TerrainFade.NONE, built = false } = {}) {
        const map = this.collisions;
        if (column < 0 || column >= map.width || row < 0 || row >= map.height) return false;
        const cell = row * map.width + column;
        const fields = map.cells[cell];
        if (Boolean(fields & CollisionField.SOLID) === Boolean(block)) return false;
        if (!block && fields & CollisionField.STEEL) return false;
        const replacement =
            !block && fade ? this.underlyingBlock(column, row, fields, true) : block;
        if (!this.unlimited && this.pending.length >= MAX_QUEUED_REGIONS) return false;
        this.pending.push({ column, row, type: "terrain", block, replacement, fade, built });
        map.cells[cell] = (fields | PENDING_TERRAIN | TERRAIN_DELAY) & ~CollisionField.CRUMBLING;
        return true;
    }

    underlyingBlock(column, row, fields, includeObjectFlags = false) {
        const objects = includeObjectFlags
            ? CollisionField.OBJECT
            : CollisionField.OBJECT_REFERENCE;
        return fields & (CollisionField.PICKUP | objects)
            ? (this.backgroundBlock?.(column, row, fields) ?? 0)
            : 0;
    }

    /** Overlay 2:2881 places the two 8x2 blocks of a four-pixel brick independently. */
    addBrick(x, y, blocks) {
        const column = Math.floor(x / COLLISION_CELL_WIDTH);
        const row = Math.floor(y / COLLISION_CELL_HEIGHT);
        this.setTerrainCell(column, row, blocks[0], { built: true });
        this.setTerrainCell(column, row + 1, blocks[1], { built: true });
    }

    /** Overlay 2:2938/2987 clears the crumbling flag even if the bounded queue is full. */
    contactSupport(x, y) {
        const column = Math.floor(x / COLLISION_CELL_WIDTH);
        const row = Math.floor(y / COLLISION_CELL_HEIGHT);
        const map = this.collisions;
        this.unlimited = false;
        if (map.cell(column, row) & CollisionField.CRUMBLING) {
            map.cells[row * map.width + column] &= ~CollisionField.CRUMBLING;
            this.setTerrainCell(column, row, 0, { fade: TerrainFade.DISSOLVE });
        }
        this.unlimited = true;
    }

    /** Overlay 2:28d7 schedules the burrower's dissolving, steel-aware excavation. */
    removeTerrainColumn(x, y, count) {
        const column = Math.floor(x / COLLISION_CELL_WIDTH);
        const row = (y >> 1) & 65535;
        if (column < 0 || column >= this.collisions.width || row >= this.collisions.height) return;
        for (let offset = 0; offset < Math.min(count, this.collisions.height - row); offset++)
            this.setTerrainCell(column, row + offset, 0, { fade: TerrainFade.DISSOLVE });
    }

    /** Overlay 2:2496/24de erases immediately, including steel; callers choose the footprint. */
    clearTerrainColumn(x, y, count) {
        const column = Math.floor(x / COLLISION_CELL_WIDTH);
        for (let offset = 0; offset < count; offset++) {
            const row = ((y + offset * COLLISION_CELL_HEIGHT) & 65535) >>> 1;
            if (column < 0 || column >= this.collisions.width || row >= this.collisions.height)
                continue;
            const cell = row * this.collisions.width + column;
            this.collisions.cells[cell] &= ~CollisionField.TERRAIN;
            this.redrawBackground(column, row);
        }
    }

    /** Overlay 2:e0a2/2503: five stepped columns, preserving steel and other collision layers. */
    eraseExplosionCrater(x, y) {
        const centerColumn = Math.floor(x / COLLISION_CELL_WIDTH);
        const centerRow = Math.floor(y / COLLISION_CELL_HEIGHT) - 1;
        const profile = [
            [-2, 0, 6],
            [-1, -2, 10],
            [0, -4, 14],
            [1, -2, 10],
            [2, 0, 6],
        ];
        const map = this.collisions;
        for (const [offset, rise, height] of profile) {
            const column = centerColumn + offset;
            if (column < 0 || column >= map.width) continue;
            for (
                let row = Math.max(0, centerRow + rise);
                row < Math.min(map.height, centerRow + rise + height);
                row++
            ) {
                const fields = map.cell(column, row);
                if (!(fields & CollisionField.SOLID) || fields & CollisionField.STEEL) continue;
                const cell = row * map.width + column;
                map.cells[cell] = fields & ~CollisionField.TERRAIN;
                this.redrawBackground(column, row);
            }
        }
    }

    /** Overlay 2:23f3 redraws the exposed layer and schedules support checks for pickups above. */
    redrawBackground(column, row) {
        const map = this.collisions;
        this.paintBlock?.(column, row, this.underlyingBlock(column, row, map.cell(column, row)));
        if (row && map.cell(column, row - 1) & CollisionField.PICKUP) this.supportChanged = true;
    }

    /** A blocker covers two columns by eight rows, clipped at the map edges. */
    setBlockerArea(x, y, active) {
        const map = this.collisions;
        let column = Math.floor(x / COLLISION_CELL_WIDTH);
        let row = Math.floor(y / COLLISION_CELL_HEIGHT);
        if (column < -1 || column >= map.width || row <= -8 || row >= map.height) return;
        const columns = column === -1 || column === map.width - 1 ? 1 : 2;
        column = Math.max(0, column);
        const endRow = Math.min(row + 8, map.height);
        row = Math.max(0, row);
        for (; row < endRow; row++)
            for (let offset = 0; offset < columns; offset++)
                this.setBlockerCell(column + offset, row, active);
    }

    step() {
        const changed = [];
        for (let index = this.pending.length - 1; index >= 0; index--) {
            const update = this.pending[index];
            const cell = update.row * this.collisions.width + update.column;
            const fields = this.collisions.cells[cell];
            if (update.type === "terrain") {
                const remaining = fields & TERRAIN_DELAY;
                if (update.fade && remaining)
                    this.paintBlock?.(update.column, update.row, update.replacement, {
                        fade: update.fade,
                        remaining,
                    });
                if (remaining) {
                    this.collisions.cells[cell] = fields - 1;
                    continue;
                }
                let result = fields & ~PENDING_TERRAIN;
                if (update.block) {
                    result |= CollisionField.SOLID;
                    if (update.built) result |= CollisionField.BUILT;
                } else result &= ~CollisionField.TERRAIN;
                this.collisions.cells[cell] = result;
                if (update.block) this.paintBlock?.(update.column, update.row, update.block);
                else this.redrawBackground(update.column, update.row);
            } else if (fields & UPDATE_DELAY) {
                this.collisions.cells[cell] = fields - DELAY_STEP;
                continue;
            } else {
                this.collisions.cells[cell] =
                    (fields & ~(BLOCKING_OBJECT | PENDING_REGION)) |
                    (update.active ? BLOCKING_OBJECT : 0);
            }
            changed.push(update);
            // Match the original unordered removal, including the next update's order.
            this.pending[index] = this.pending.at(-1);
            this.pending.pop();
        }
        return changed;
    }
}
