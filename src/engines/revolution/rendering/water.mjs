import { cylinderPoint } from "./actors.mjs";
import { ROWS, COLUMNS } from "../resources/level.mjs";
import { waveEdge } from "../water.mjs";

// Fluid sections share their edge phases. Only the surface and the outer wall are visible.
export function waterMesh(sections, elapsed) {
    const vertices = [];
    for (const section of sections) {
        const { depth, color, corners } = section;
        if (depth <= 0) continue;
        const tint = color.map((value) => value / 255);
        const base = (index) => [...corners[index].base, ...tint];
        const surface = corners.map(({ base, axis }, index) => {
            const { height, highlight } = waveEdge(
                section,
                Number(index === 1 || index === 2),
                elapsed,
            );
            return [
                ...base.map((value, i) => value + axis[i] * height),
                ...tint.map((value) => value + (1 - value) * highlight),
            ];
        });
        const [left, right, innerRight, innerLeft] = surface;
        vertices.push(
            ...base(1),
            ...base(0),
            ...left,
            ...base(1),
            ...left,
            ...right,
            ...left,
            ...innerLeft,
            ...right,
            ...right,
            ...innerLeft,
            ...innerRight,
        );
    }
    return new Float32Array(vertices);
}

// 00428828 and 0042b22d. Acid pulses over a four-second cycle.
export function waterOpacity(section, elapsed) {
    if (section.lava) return 1;
    if (section.acid) return (191 + 64 * Math.sin((elapsed * Math.PI) / 2)) / 255;
    return 128 / 255;
}

// 0042b098 places an eight-unit strip on the inner wall at each waterline.
export function waterGlows(vertices, sections, elapsed) {
    const groups = new Map();
    for (const s of sections) {
        if (!s.depth) continue;
        const fade = Math.min(1, Math.max(0, ((8 - s.maxDepth + s.depth) * 32 - 1) / 255));
        if (!fade) continue;
        if (!groups.has(s.glow)) groups.set(s.glow, []);
        const data = groups.get(s.glow);
        const ends = [0, 1].map((edge) => s.bottom + waveEdge(s, edge, elapsed).height - 0.2);
        for (const [u, v] of [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 0],
            [1, 1],
            [0, 1],
        ]) {
            const y = Math.min(ROWS - 0.1, ends[u] + v * 8);
            const point = cylinderPoint(vertices, s.left + u * 8, Math.max(0, y), 0.01);
            data.push(...point, u, 1 - v, fade, fade, fade);
        }
    }
    return groups;
}

// The original draws another six triangles per sector after the liquid.
// Two authored normals control the highlights as the camera turns.
export function reflections(sections, elapsed, camera, lighting) {
    const data = [];
    for (const s of sections) {
        if (!s.depth) continue;
        const points = s.reflection.slice();
        for (const edge of [0, 1]) {
            const { base, axis } = s.corners[edge];
            const { height } = waveEdge(s, edge, elapsed);
            points[6 + edge] = base.map((v, i) => v + height * axis[i]);
        }
        const view = camera.map((v, i) => v - s.corners[0].base[i]);
        const length = Math.hypot(...view);
        const [front, back] = s.normals.map(
            (n) => 0.75 * (n.reduce((sum, v, i) => sum + v * view[i], 0) / length) ** 4,
        );
        const index = (Math.floor(s.bottom) * COLUMNS) / 2 + Math.floor(s.left / 2);
        const light = lighting.colors[lighting.lightIndices[index]];
        for (const [amount, triangles] of [
            [front + 1 / 16, [0, 1, 2, 0, 2, 3]],
            [front + 1 / 4, [0, 4, 1, 0, 5, 4]],
            [back, [4, 5, 6, 4, 6, 7]],
        ]) {
            const tint = light.map((v) => Math.min(1, (1 + v) * 0.5 * amount));
            for (const i of triangles) data.push(...points[i], ...tint);
        }
    }
    return new Float32Array(data);
}
