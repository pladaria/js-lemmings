import { COLUMNS, ROWS } from "../resources/level.mjs";
import { cylinderPoint } from "./actors.mjs";

// 004026e0 and 0040d5e0 add -1400 * dt^2 to velocity per update.
// Use a fixed 60 Hz reference so the arc is independent of the display.
export function particleHeight({ age, vy }) {
    return vy * age - 0.5 * (1400 / 60) * age * age;
}

// Launch vectors are differences of two world positions on the original
// mesh. A particle can start at either endpoint of the impulse.
export function impactPosition(vertices, particle) {
    const { x, y, depth, impulse, age, vx, vz } = particle;
    const origin = cylinderPoint(vertices, x, y, depth);
    const point = [
        origin[0] + vx * age,
        origin[1] + particleHeight(particle),
        origin[2] + vz * age,
    ];
    if (impulse) {
        const startY = y + (impulse.offset ?? 0);
        const start = startY === y ? origin : cylinderPoint(vertices, x, startY, depth);
        const target = cylinderPoint(vertices, x, startY + impulse.up, depth + impulse.outward);
        for (let i = 0; i < 3; i++) point[i] += (target[i] - start[i]) * age;
    }
    return point;
}

// Quad indices from 004b2b80, shared by the fragments in 00495f47.
const faces = [
    [0, 1, 2, 3],
    [1, 5, 6, 2],
    [5, 4, 7, 6],
    [4, 0, 3, 7],
    [0, 4, 5, 1],
    [2, 6, 7, 3],
];

export function appendDebris(data, vertices, chip) {
    const { x, y, depth, age, duration, vx, vz, spin, tilt, flat } = chip;
    if (age < 0) return;
    const origin = cylinderPoint(vertices, x + 0.5, y + 0.5, depth);
    origin[0] += age * vx;
    origin[1] += particleHeight(chip);
    origin[2] += age * vz;
    const size = Math.min(1, (1 - age / duration) / 0.3);
    const yaw = age * spin * Math.PI * 2,
        pitch = age * tilt * Math.PI * 2;
    const c = Math.cos(yaw),
        s = Math.sin(yaw);
    const cp = Math.cos(pitch),
        sp = Math.sin(pitch);
    const points = chip.corners.map(([a, b, d]) => {
        const z = b * sp + d * cp;
        return [
            origin[0] + size * (a * c - z * s),
            origin[1] + size * (b * cp - d * sp),
            origin[2] + size * (a * s + z * c),
        ];
    });
    for (let face = 0; face < (flat ? 1 : faces.length); face++) {
        const light = face === 0 ? 1 : 0.72;
        for (const i of [0, 1, 2, 0, 2, 3]) {
            const u = (x + Number(i === 1 || i === 2)) / COLUMNS,
                v = (y + Number(i >= 2)) / ROWS;
            data.push(...points[faces[face][i]], u, v, light, light, light);
        }
    }
}
