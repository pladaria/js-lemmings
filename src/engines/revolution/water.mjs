import { COLUMNS } from "./resources/level.mjs";
import { ACID, WATER, LAVA } from "./actions.mjs";

// Fluid settings initialized by 00428828 in the patched game.
const WATER_RATE = 2;
const ACID_RATE = 1;
const LAVA_RATE = 0.5;

export function createWater(cells, sections) {
    return sections.map((section) => {
        const depth = section.empty ? section.minDepth : section.maxDepth;
        const water = { ...section, depth, target: depth };
        // The serialized grid contains even the sections that start empty.
        updateRows(cells, water, Math.floor(section.top));
        return water;
    });
}

function updateRows(cells, section, previous) {
    const flag = section.acid ? ACID : section.lava ? LAVA : WATER;
    const top = Math.floor(section.bottom + section.depth + 1e-9);
    for (let y = Math.min(previous, top); y < Math.max(previous, top); y++) {
        for (let x = section.left; x < section.right; x++) {
            const index = y * COLUMNS + x;
            if (y < top) cells[index] |= flag;
            else cells[index] &= ~flag;
        }
    }
}

export function advanceWater(cells, sections, dt) {
    for (const section of sections) {
        if (section.depth === section.target) continue;
        const before = Math.floor(section.bottom + section.depth + 1e-9);
        const delta = (section.acid ? ACID_RATE : section.lava ? LAVA_RATE : WATER_RATE) * dt;
        if (section.target > section.depth)
            section.depth = Math.min(section.target, section.depth + delta);
        else section.depth = Math.max(section.target, section.depth - delta);
        updateRows(cells, section, before);
    }
}

export function waterAt(sections, x, y) {
    return sections.find(
        (section) =>
            x >= section.left &&
            x < section.right &&
            y >= section.bottom &&
            y < section.bottom + section.depth,
    );
}

// 0042c6f4 interpolates the same animated edge heights used by the fluid mesh.
export function waveEdge(section, edge, elapsed) {
    const cycle = section.acid ? 0.8 : section.lava ? 8 : 2;
    const wavelength = section.acid ? 2 : section.lava ? 16 : 4;
    const amplitude = section.acid ? 0.25 : section.lava ? 1 : 0.5;
    const phase = 2 * Math.PI * (elapsed / cycle + (section.sector + edge) / wavelength);
    return {
        height: Math.max(0, section.depth + amplitude * Math.sin(phase)),
        highlight: ((1 - Math.cos(phase)) / 2) ** 2,
    };
}

export function surfaceY(section, x, elapsed) {
    const u = (x - section.left) / (section.right - section.left);
    const left = waveEdge(section, 0, elapsed).height;
    const right = waveEdge(section, 1, elapsed).height;
    return section.bottom + left * (1 - u) + right * u;
}
