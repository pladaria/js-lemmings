export const COLLISION_CELL_WIDTH = 8;
export const COLLISION_CELL_HEIGHT = 2;

// Original collision fields are independent layers within each 8x2 region.
export const CollisionField = Object.freeze({
    TERRAIN: 0x22fe0000,
    OBJECT: 0x4801ff00,
    CONTACT: 0x40000000,
    PICKUP: 0x80000000,
    SOLID: 0x00200000,
    WATER: 0x08000000,
    STEEL: 0x00400000,
    BUILT: 0x02000000,
    CRUMBLING: 0x20000000,
    OBJECT_REFERENCE: 0x0001ff00,
});

const FIELD_PRIORITY = [CollisionField.TERRAIN, CollisionField.OBJECT, CollisionField.PICKUP];

export const ProbeStatus = Object.freeze({
    CLEAR: "clear",
    PARTIAL: "partial",
    FULL: "full",
    STOPPED: "stopped",
});

// Original predicate table at overlay 2:767a, independent of CPU flags or segmented storage.
export const COLUMN_PROBE_RULES = Object.freeze(
    [
        [0x00200088, 0],
        [0x00200080, 0x10000000],
        [0x00200080, 0],
        [0x20100000, 0],
        [0x10000000, 0],
        [0x00400000, 0],
        [0x80000000, 0],
        [0x00600008, 0],
        [0x10000080, 0],
        [0x40000000, 0],
        [0x08000000, 0],
        [0x10200088, 0],
    ].map(([mask, stopMask]) => Object.freeze({ mask, stopMask })),
);

export const CollisionProbe = Object.freeze({
    WALKING_SUPPORT: COLUMN_PROBE_RULES[0],
    SOLID_SUPPORT: COLUMN_PROBE_RULES[2],
    SUPPORT_CONTACT: COLUMN_PROBE_RULES[3],
    BLOCKING_OBJECT: COLUMN_PROBE_RULES[4],
    PICKUP: COLUMN_PROBE_RULES[6],
    FALLING_SUPPORT: COLUMN_PROBE_RULES[7],
    STEP_OBSTRUCTION: COLUMN_PROBE_RULES[8],
    WATER: COLUMN_PROBE_RULES[10],
    SWIMMING_OBSTRUCTION: COLUMN_PROBE_RULES[11],
});

/** Resident 5dfc/600a: replacing a field preserves the other collision layers in that region. */
export function mergeCollisionFields(previous, incoming, onlyEmpty = false) {
    for (const field of FIELD_PRIORITY)
        if (incoming & field) {
            if (onlyEmpty && previous & field) return previous >>> 0;
            return ((previous & ~field) | incoming) >>> 0;
        }
    return previous >>> 0;
}

/** The original coarse collision grid is separate from the full-resolution indexed landscape. */
export class ChroniclesCollisionMap {
    constructor(width, height) {
        if (
            !Number.isInteger(width) ||
            !Number.isInteger(height) ||
            width <= 0 ||
            height <= 0 ||
            width % COLLISION_CELL_WIDTH ||
            height % COLLISION_CELL_HEIGHT
        )
            throw new RangeError("Invalid Chronicles collision map dimensions");
        this.width = width / COLLISION_CELL_WIDTH;
        this.height = height / COLLISION_CELL_HEIGHT;
        this.cells = new Uint32Array(this.width * this.height);
    }

    cell(x, y) {
        if (x < 0 || y < 0 || x >= this.width || y >= this.height) return 0;
        return this.cells[y * this.width + x];
    }

    at(x, y) {
        return this.cell(
            Math.floor(x / COLLISION_CELL_WIDTH),
            Math.floor(y / COLLISION_CELL_HEIGHT),
        );
    }

    /** Overlay 2:7597 samples an eight-pixel column as four distinct collision regions. */
    probeColumn(x, y, { mask, stopMask = 0 }) {
        let occupancy = 0;
        for (let row = 0; row < 4; row++) {
            const fields = this.at(x, y + row * COLLISION_CELL_HEIGHT);
            if (fields & stopMask) return { status: ProbeStatus.STOPPED, occupancy: 0 };
            if (fields & mask) occupancy |= 8 >> row;
        }
        const status =
            occupancy === 0
                ? ProbeStatus.CLEAR
                : occupancy === 15
                  ? ProbeStatus.FULL
                  : ProbeStatus.PARTIAL;
        return { status, occupancy };
    }

    set(x, y, fields, onlyEmpty = false) {
        if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
        const index = y * this.width + x;
        this.cells[index] = mergeCollisionFields(this.cells[index], fields, onlyEmpty);
    }

    /** Resident 56d5/576d: stamp resource collision regions and instance references. */
    stamp(shape, x, y, { reference = 0, onlyEmpty = false } = {}) {
        const left = Math.trunc(x / COLLISION_CELL_WIDTH),
            top = Math.trunc(y / COLLISION_CELL_HEIGHT);
        for (let row = 0; row < shape.height; row++)
            for (let column = 0; column < shape.width; column++) {
                const flags = shape.cells[row * shape.width + column];
                if (!flags) continue;
                // Trigger and object IDs occupy a separate field supplied by the owning instance.
                const mask = flags & 0xc400 ? 0xe800 : 0xeafe;
                const fields = (((flags & mask) << 16) | reference) >>> 0;
                this.set(left + column, top + row, fields, onlyEmpty);
            }
    }
}
