import { SOLID, GATE } from "../actions.mjs";
import { ATLAS_HEIGHT, ATLAS_WIDTH, COLUMNS, ROWS, SECTORS } from "../resources/level.mjs";

const SECTOR_WIDTH = COLUMNS / SECTORS;
export const RING_HEIGHT = 16;
const STRIDE = COLUMNS + 1;
const LAYER_SIZE = STRIDE * (ROWS + 1);
const INNER = 0;
const OUTER = LAYER_SIZE;
const GATE_FACE = 2 * LAYER_SIZE;

function faceOffset(cell) {
    if (!(cell & SOLID)) return INNER;
    return cell & GATE ? GATE_FACE : OUTER;
}

// 0043d298 interpolates the authored rings. A perfect circle would lose the
// variations in radius and height encoded in each level.
export function gridPoint(vertices, x, y, layer) {
    const sector = Math.floor(x / SECTOR_WIDTH);
    const ring = Math.max(0, Math.min(Math.floor(y / RING_HEIGHT), ROWS / RING_HEIGHT - 1));
    const u = x / SECTOR_WIDTH - sector,
        v = y / RING_HEIGHT - ring;
    const left = (ring * SECTORS + (sector & 31)) * 6 + layer * 3;
    const right = (ring * SECTORS + ((sector + 1) & 31)) * 6 + layer * 3;
    const step = SECTORS * 6;
    const point = [];
    for (let i = 0; i < 3; i++) {
        const a = vertices[left + i] * (1 - u) + vertices[right + i] * u;
        const b = vertices[left + step + i] * (1 - u) + vertices[right + step + i] * u;
        point.push(a * (1 - v) + b * v);
    }
    return point;
}

export function cylinderMesh({ vertices, cells, gameplay }) {
    // 0043a1a6 gives gates their own vertices. The same grid point can also
    // belong to a stationary platform (0043a2fd), even at a shared corner.
    const hasGates = gameplay?.gates.length || cells.some((cell) => cell & GATE);
    // Duplicate the seam vertices so that U always interpolates over one cell.
    const positions = new Float32Array(LAYER_SIZE * (hasGates ? 3 : 2) * 5);
    let cursor = 0;
    for (let layer = 0; layer <= 1; layer++) {
        // Sample four texels higher to move the painted shadows down to the ledges.
        const offsetV = layer === INNER ? 4 / ATLAS_HEIGHT : 0;
        for (let y = 0; y <= ROWS; y++) {
            for (let x = 0; x <= COLUMNS; x++) {
                const point = gridPoint(vertices, x, y, layer);
                positions.set(point, cursor);
                cursor += 3;
                positions[cursor++] = x / COLUMNS;
                positions[cursor++] = y / ROWS + offsetV;
            }
        }
    }

    if (hasGates) positions.copyWithin(GATE_FACE * 5, OUTER * 5, GATE_FACE * 5);
    return { positions, ...cylinderIndices(cells) };
}

export function cylinderIndices(cells) {
    const outside = [],
        inside = [];
    for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLUMNS; x++) {
            const offset = faceOffset(cells[y * COLUMNS + x]);
            const i = y * STRIDE + x + offset;
            const faces = offset === INNER ? inside : outside;
            faces.push(i, i + 1, i + STRIDE + 1, i, i + STRIDE + 1, i + STRIDE);
        }
    }
    return {
        indices: new Uint32Array(outside.concat(inside)),
        counts: [outside.length, inside.length],
    };
}

// 00463250 extends a single OUT texel row or column across the depth of a
// ledge. Inset the ends of the whole exposed span, not each individual cell.
// The original offsets are 1/512 and 1/128 of a 128-pixel texture tile.
const INSET_U = 0.25 / ATLAS_WIDTH;
const INSET_V = 0.25 / ATLAS_HEIGHT;
const TOP_OFFSET = 1.25 / ATLAS_HEIGHT;

export function cylinderWalls(cells, positions) {
    const left = [],
        right = [],
        horizontal = [];
    function vertex(data, index, u, v) {
        const i = index * 5;
        data.push(positions[i], positions[i + 1], positions[i + 2], u, v);
    }
    function strip(data, offset, start, end, u0, v0, u1, v1) {
        vertex(data, start, u0, v0);
        vertex(data, end, u1, v1);
        vertex(data, end + offset, u1, v1);
        vertex(data, start, u0, v0);
        vertex(data, end + offset, u1, v1);
        vertex(data, start + offset, u0, v0);
    }
    // A gate can move independently of the adjacent terrain. Keep its spans
    // separate, and split at the 8 by 16 boundaries of the original mesh.
    // 00461429 skips the upper boundary, leaving a gap where solid terrain
    // meets the crown. Treat the space above the last row as empty for rendering.
    const material = (x, y) => (y === ROWS ? INNER : faceOffset(cells[y * COLUMNS + (x & 255)]));
    // During retraction the fixed wall extends past the gate (00461429).
    const exposed = (a, b) => a === OUTER || b === INNER;
    for (let x = 0; x < COLUMNS; x++) {
        for (let y = 0; y < ROWS;) {
            const west = material(x - 1, y),
                east = material(x, y);
            const bottom = y++;
            if (west === east) continue;
            while (y % RING_HEIGHT && material(x - 1, y) === west && material(x, y) === east) y++;
            const isLeft = exposed(east, west);
            const column = x === 0 && !isLeft ? COLUMNS : x;
            const u = column / COLUMNS + (isLeft ? INSET_U : -INSET_U);
            strip(
                isLeft ? left : right,
                isLeft ? east : west,
                bottom * STRIDE + column,
                y * STRIDE + column,
                u,
                bottom / ROWS + INSET_V,
                u,
                y / ROWS - INSET_V,
            );
        }
    }
    for (let y = 1; y <= ROWS; y++) {
        for (let x = 0; x < COLUMNS;) {
            const below = material(x, y - 1),
                above = material(x, y);
            const start = x++;
            if (below === above) continue;
            while (x % SECTOR_WIDTH && material(x, y - 1) === below && material(x, y) === above)
                x++;
            const isTop = exposed(below, above);
            const v = isTop ? (y - 1) / ROWS + TOP_OFFSET : y / ROWS + INSET_V;
            strip(
                horizontal,
                isTop ? below : above,
                y * STRIDE + start,
                y * STRIDE + x,
                start / COLUMNS + INSET_U,
                v,
                x / COLUMNS - INSET_U,
                v,
            );
        }
    }
    // 00461193 reads the same three brightness factors in every level.
    return {
        data: new Float32Array(left.concat(right, horizontal)),
        batches: [
            { count: left.length / 5, brightness: 0.85 },
            { count: right.length / 5, brightness: 0.65 },
            { count: horizontal.length / 5, brightness: 1 },
        ],
    };
}

// An opening gate retracts towards the inner cylinder. The outer faces need to
// stay in the mesh until the movement completes, even when closing from a gap.
export function visibleTerrain({ cells, gates }) {
    let result = cells;
    for (const gate of gates) {
        if (!gate.open || gate.target === 0) continue;
        if (result === cells) result = cells.slice();
        for (let y = gate.bottom; y < gate.top; y++)
            for (let x = gate.left; x < gate.right; x++) result[y * COLUMNS + x] |= SOLID | GATE;
    }
    return result;
}

// 00426fcc applies a different quadratic curve in each direction.
export function moveGateVertices(positions, original, gate) {
    const t = gate.position;
    const depth = gate.target === 1 ? 1 - (1 - t) ** 2 : t * t;
    for (let y = gate.bottom; y <= gate.top; y++) {
        for (let x = gate.left; x <= gate.right; x++) {
            const inner = (y * STRIDE + x) * 5;
            const outer = inner + OUTER * 5;
            const moving = inner + GATE_FACE * 5;
            for (let axis = 0; axis < 3; axis++) {
                const base = original[inner + axis];
                positions[moving + axis] = base + (original[outer + axis] - base) * depth;
            }
        }
    }
}

// Limit gates place their panel and two digits on the cylinder itself (00423e6d).
export function gateCounter(vertices, { counterX: x, counterY: y }) {
    const data = [];
    function panel(left, bottom, width, height, offset) {
        for (const [u, v] of [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 0],
            [1, 1],
            [0, 1],
        ]) {
            const point = gridPoint(vertices, left + u * width, bottom + v * height, 1);
            // Separate the faceplate and digits along the cylinder radius.
            const scale = 1 + offset / Math.hypot(point[0], point[2]);
            data.push(point[0] * scale, point[1], point[2] * scale, u, v, 1, 1, 1, 1);
        }
    }
    panel(x, y - 1.3, 8.2, 6.1, 0.3);
    panel(x + 1.3, y + 0.35, 2.1, 3.5, 0.5);
    panel(x + 4, y + 0.35, 2.1, 3.5, 0.5);
    return data;
}
