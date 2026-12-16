import { cylinderPoint } from "./actors.mjs";
import { RING_HEIGHT } from "./cylinder.mjs";
import { lightAt } from "./lighting.mjs";
import { ROWS } from "../resources/level.mjs";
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
        const top = Math.min(ROWS - 0.1, s.top + 8);
        if (!s.depth || top <= s.top) continue;
        const fade = Math.min(1, Math.max(0, ((8 - s.maxDepth + s.depth) * 32 - 1) / 255));
        if (!fade) continue;
        if (!groups.has(s.glow)) groups.set(s.glow, []);
        const data = groups.get(s.glow);
        // 00441e06 splits the strip at cylinder rings. Only its lower edge
        // follows the waves (0042b22d). The top stays at the original height.
        const ring = (Math.floor(s.top / RING_HEIGHT) + 1) * RING_HEIGHT;
        const row = (y) => {
            // 0043faf4 assigns V=1 at the waterline in Direct3D. Our BMP rows
            // are bottom-up, so the strongest part of the mask is at V=0.
            const v = (y - s.top) / (top - s.top);
            return [0, 1].map((edge) => {
                const height = y === s.top ? s.bottom + waveEdge(s, edge, elapsed).height - 0.2 : y;
                const point = cylinderPoint(vertices, s.left + edge * 8, Math.max(0, height), 0.01);
                return [...point, edge, v, fade, fade, fade];
            });
        };
        let [left, right] = row(s.top);
        for (const y of ring < top ? [ring, top] : [top]) {
            const [upperLeft, upperRight] = row(y);
            data.push(...left, ...upperLeft, ...upperRight, ...left, ...upperRight, ...right);
            left = upperLeft;
            right = upperRight;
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
        // 0042b22d uses the right outer vertex for the view vector and
        // samples the light halfway up the current volume, even while draining.
        const view = camera.map((v, i) => v - s.corners[1].base[i]);
        const length = Math.hypot(...view);
        const [front, back] = s.normals.map(
            (n) => 0.75 * (n.reduce((sum, v, i) => sum + v * view[i], 0) / length) ** 4,
        );
        const light = lightAt(lighting, (s.left + s.right) / 2, s.bottom + s.depth / 2);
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
