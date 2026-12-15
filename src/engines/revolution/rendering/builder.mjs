import { COLUMNS, ROWS } from "../resources/level.mjs";
import { bodyRow, footX, wrap } from "../actions.mjs";
import { cylinderPoint } from "./actors.mjs";
import { gridPoint } from "./cylinder.mjs";

// 004102e2 displays the loose step from frame 2 to frame 13. Its mesh
// grows throughout the stroke. The pivot only moves during the second half.
export function stepPose(actor) {
    const { duration, cycleStart } = actor.work;
    const frame = ((actor.age - cycleStart) * 16) / duration;
    if (frame < 2 || frame > 13) return null;
    const growth = (frame - 2) / 11;
    const swing = Math.max(0, 2 * growth - 1);
    const { gravity, direction, depth } = actor;
    const dx = direction > 0 ? 2 * swing : 1 - swing;
    const lift = swing < 0.5 ? 5 : 5 * (1 - swing);
    return {
        growth,
        swing,
        x: wrap(footX(actor) + dx),
        y: bodyRow(actor) + gravity * lift,
        depth: depth + (0.5 - depth) * swing,
    };
}

// The twelve corners are sampled from the two destination cells, including
// the seam between sectors. Use their actual OUT texture while in flight.
export function stepMesh(vertices, actor) {
    const pose = stepPose(actor);
    if (!pose) return [];
    const { direction, gravity } = actor;
    const left = wrap(footX(actor) + (direction > 0 ? 1 : -2));
    const bottom = bodyRow(actor);
    const pivot = cylinderPoint(vertices, pose.x, pose.y, pose.depth);
    const center = cylinderPoint(vertices, left + 1, bottom + 0.5, 0.5);
    const yaw = Math.atan2(-pivot[0], pivot[2]);
    const endYaw = Math.atan2(-center[0], center[2]);
    const quarter = ((1 - pose.swing) * Math.PI) / 2;
    const roll = quarter * direction * gravity;
    const heading = yaw;
    const scale = (1 + 2 * pose.growth) / 3;
    const points = [];
    for (let i = 0; i < 12; i++) {
        const col = i % 3,
            row = Math.floor(i / 3) % 2,
            layer = Math.floor(i / 6);
        const point = gridPoint(vertices, left + col, bottom + row, layer);
        const dx = point[0] - center[0],
            dz = point[2] - center[2];
        const across = (-dx * Math.cos(endYaw) - dz * Math.sin(endYaw)) * scale;
        // The small end of the morph collapses the outer layer onto the inner one.
        const up = (point[1] - center[1]) * scale + 0.5 * gravity;
        const inner = gridPoint(vertices, left + col, bottom + row, 0);
        const initial =
            ((inner[2] - center[2]) * Math.cos(endYaw) -
                (inner[0] - center[0]) * Math.sin(endYaw)) /
            3;
        const outward =
            (dz * Math.cos(endYaw) - dx * Math.sin(endYaw)) * pose.growth +
            initial * (1 - pose.growth);
        const turn = direction * quarter;
        const horizontal = across * Math.cos(turn) + outward * Math.sin(turn);
        const radial = outward * Math.cos(turn) - across * Math.sin(turn);
        const side = horizontal * Math.cos(roll) - up * Math.sin(roll);
        points.push([
            pivot[0] - side * Math.cos(heading) - radial * Math.sin(heading),
            pivot[1] + up * Math.cos(roll) + horizontal * Math.sin(roll),
            pivot[2] - side * Math.sin(heading) + radial * Math.cos(heading),
            (left + col) / COLUMNS,
            (bottom + row) / ROWS,
        ]);
    }
    const data = [];
    function face(a, b, c, d, light = 1) {
        for (const i of [a, b, c, a, c, d]) {
            const [x, y, z, u, v] = points[i];
            data.push(x, y, z, u, v, light, light, light);
        }
    }
    for (let i = 0; i < 2; i++) {
        face(i, i + 1, i + 4, i + 3);
        face(i + 6, i + 7, i + 10, i + 9);
        face(i, i + 1, i + 7, i + 6, 0.72);
        face(i + 3, i + 4, i + 10, i + 9, 0.72);
    }
    face(0, 3, 9, 6, 0.72);
    face(2, 5, 11, 8, 0.72);
    return data;
}
