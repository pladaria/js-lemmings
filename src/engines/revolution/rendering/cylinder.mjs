import { COLUMNS, ROWS, SECTORS } from "../resources/level.mjs";

const SOLID = 1;
const STRIDE = COLUMNS + 1;
const LAYER_SIZE = STRIDE * (ROWS + 1);

// 0043d298 interpolates the authored rings. A perfect circle would lose the
// variations in radius and height encoded in each level.
export function gridPoint(vertices, x, y, layer) {
    const sector = Math.floor(x / 8);
    const ring = Math.min(Math.floor(y / 16), ROWS / 16 - 1);
    const u = x / 8 - sector,
        v = y / 16 - ring;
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

export function cylinderMesh({ vertices, cells }) {
    // Duplicate the seam vertices so that U always interpolates over one cell.
    const positions = new Float32Array(LAYER_SIZE * 2 * 5);
    let cursor = 0;
    for (let layer = 0; layer <= 1; layer++) {
        for (let y = 0; y <= ROWS; y++) {
            for (let x = 0; x <= COLUMNS; x++) {
                const point = gridPoint(vertices, x, y, layer);
                positions.set(point, cursor);
                cursor += 3;
                positions[cursor++] = x / COLUMNS;
                positions[cursor++] = y / ROWS;
            }
        }
    }

    return { positions, ...cylinderIndices(cells) };
}

export function cylinderIndices(cells) {
    const outside = [],
        inside = [],
        walls = [];
    function quad(list, a, b, c, d) {
        list.push(a, b, c, a, c, d);
    }
    const solid = (x, y) => (cells[y * COLUMNS + (x & 255)] & SOLID) !== 0;
    for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLUMNS; x++) {
            const ground = solid(x, y);
            const corner = y * STRIDE + x;
            const i = corner + (ground ? LAYER_SIZE : 0);
            quad(ground ? outside : inside, i, i + 1, i + STRIDE + 1, i + STRIDE);
            if (ground !== solid(x - 1, y))
                quad(
                    walls,
                    corner,
                    corner + STRIDE,
                    corner + STRIDE + LAYER_SIZE,
                    corner + LAYER_SIZE,
                );
            if (y && ground !== solid(x, y - 1))
                quad(walls, corner, corner + 1, corner + 1 + LAYER_SIZE, corner + LAYER_SIZE);
        }
    }
    return {
        indices: new Uint16Array(outside.concat(inside, walls)),
        counts: [outside.length, inside.length, walls.length],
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
            for (let x = gate.left; x < gate.right; x++) result[y * COLUMNS + x] |= SOLID;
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
            const outer = inner + LAYER_SIZE * 5;
            for (let axis = 0; axis < 3; axis++) {
                const base = original[inner + axis];
                positions[outer + axis] = base + (original[outer + axis] - base) * depth;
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
            data.push(point[0] * scale, point[1], point[2] * scale, u, v, 1, 1, 1);
        }
    }
    panel(x, y - 1.3, 8.2, 6.1, 0.3);
    panel(x + 1.3, y + 0.35, 2.1, 3.5, 0.5);
    panel(x + 4, y + 0.35, 2.1, 3.5, 0.5);
    return data;
}
