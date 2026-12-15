import { Action, bodyRow, SOLID, wrap } from "../actions.mjs";
import { COLUMNS } from "../resources/level.mjs";
import { gridPoint } from "./cylinder.mjs";

export function cylinderPoint(vertices, x, y, depth) {
    const inner = gridPoint(vertices, x, y, 0);
    const outer = gridPoint(vertices, x, y, 1);
    return inner.map((v, i) => v + (outer[i] - v) * depth);
}

// The physical X coordinate is a boundary. Keep the billboard on the open
// side of a wall without shifting the collision probe or the next stroke.
export function spriteColumn(sim, actor, view) {
    const { x, action } = actor;
    if (
        actor.boarding ||
        actor.transfer ||
        ![Action.WALK, Action.FALL, Action.OPEN, Action.FLOAT, Action.CLIMB].includes(action)
    )
        return x;
    const solid = (column) =>
        [0, 1, 2].some((row) => sim.cell(column, bodyRow(actor, row)) & SOLID);
    const origin = spriteOrigin(view, actor.direction > 0);
    // Eight sprite pixels per world unit. One column subtends 1/COLUMNS of a turn.
    const pixelsPerColumn = (8 * (50 + 10 * actor.depth) * 2 * Math.PI) / COLUMNS;
    let min = x - 2,
        max = x + 2;
    for (let i = 0; i < 2; i++) {
        const left = Math.floor(x) - i,
            right = Math.ceil(x) + i;
        if (solid(left - 1)) min = Math.max(min, left + origin / pixelsPerColumn);
        if (solid(right)) max = Math.min(max, right - (view.width - origin) / pixelsPerColumn);
    }
    return wrap(min > max ? (min + max) / 2 : Math.min(max, Math.max(min, x)));
}

// 0047a57d mirrors the authored hotspot with the image, including frames
// whose transparent margins were cropped asymmetrically.
export function spriteOrigin(view, mirrored) {
    return mirrored ? view.width - view.origin : view.origin;
}

export function balloonPlacement(vertices, exit, rest) {
    const result = rest.slice();
    const [x, y, z] = cylinderPoint(vertices, exit.x, exit.y, exit.depth);
    result.set([x, y, z], 12);
    if (exit.departing) {
        const pitch = Math.sin(exit.phase) * 0.02 * Math.PI * 2;
        const roll = Math.cos(exit.phase) * 0.02 * Math.PI * 2;
        for (let i = 0; i < 3; i++) {
            const up = rest[i + 4] * Math.cos(pitch) + rest[i + 8] * Math.sin(pitch);
            result[i + 8] = rest[i + 8] * Math.cos(pitch) - rest[i + 4] * Math.sin(pitch);
            result[i] = rest[i] * Math.cos(roll) + up * Math.sin(roll);
            result[i + 4] = up * Math.cos(roll) - rest[i] * Math.sin(roll);
        }
    }
    return result;
}

// Fish depth is measured in tenths of a cylinder layer (00465fa0).
export function fishPlacement(vertices, { position, velocity }) {
    const [x, y, z] = position;
    const origin = cylinderPoint(vertices, x, y, z / 10);
    const next = cylinderPoint(
        vertices,
        x + velocity[0] * 0.01,
        y + velocity[1] * 0.01,
        (z + velocity[2] * 0.01) / 10,
    );
    const [dx, dy, dz] = next.map((n, i) => n - origin[i]);
    const yaw = Math.atan2(dx, dz),
        pitch = Math.atan2(dy, Math.hypot(dx, dz));
    const c = Math.cos(yaw),
        s = Math.sin(yaw),
        up = Math.sin(pitch),
        flat = Math.cos(pitch);
    return new Float32Array([
        c,
        0,
        -s,
        0,
        -s * up,
        flat,
        -c * up,
        0,
        s * flat,
        up,
        c * flat,
        0,
        ...origin,
        1,
    ]);
}
