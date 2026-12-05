import assert from "node:assert/strict";
import { test } from "node:test";

import { Renderer } from "../src/graphics/renderer.mjs";
import { Terrain } from "../src/graphics/terrain.mjs";

import { main, repository } from "./helpers.mjs";

function renderer() {
    return new Renderer({ width: 320, height: 200, getContext: () => ({}) }, main);
}
function game(palette) {
    return {
        palette,
        level: { rate: 50 },
        skills: Array(8).fill(0),
        selectedSkill: 0,
        active: 0,
        percent: 0,
        remaining: 300,
        view: 16,
        entities: () => [],
        terrain: new Terrain(),
    };
}
function pixel(surface, x, y) {
    const start = (y * surface.width + x) * 4;
    return Array.from(surface.rgba.subarray(start, start + 3));
}

// Original copy routine 57d1 writes the four panel planes without rearranging them.
function originalPanelColor(x, y) {
    const byte = (y - 160) * 40 + (x >>> 3),
        bit = 128 >>> (x & 7);
    let color = 0;
    for (let plane = 0; plane < 4; plane++)
        if (main[2].data[plane * 1600 + byte] & bit) color |= 1 << plane;
    return color;
}

test("VGA toolbar and font follow the level palette across cached renders", async () => {
    const view = renderer();
    for (const style of [0, 1, 2, 3, 4, 0]) {
        const { metadata } = await repository.loadGraphicsSet(style);
        const level = game(metadata.palette);
        view.begin(320, 200);
        view.hud(level, null);
        for (let y = 185; y < 200; y++) {
            for (let x = 0; x < 208; x++) {
                if (x === 32 || x === 47 || (y === 199 && x >= 32 && x <= 47)) continue;
                assert.deepEqual(
                    pixel(view.surface, x, y),
                    level.palette[originalPanelColor(x, y)],
                    `Style ${style}, toolbar pixel ${x},${y}`,
                );
            }
        }
        // Routine 7708 copies O's planes to display planes 0, 1 and 3.
        const glyph = 6560 + 576 + ("O".charCodeAt(0) - 65) * 48;
        for (let y = 0; y < 16; y++) {
            for (let x = 0; x < 8; x++) {
                const bit = 128 >>> x;
                let color = 0;
                if (main[2].data[glyph + y] & bit) color |= 1;
                if (main[2].data[glyph + 16 + y] & bit) color |= 2;
                if (main[2].data[glyph + 32 + y] & bit) color |= 8;
                assert.deepEqual(pixel(view.surface, 112 + x, 160 + y), level.palette[color]);
            }
        }
    }
});

test("minimap, counters and selection use palette colors and retain the panel border", async () => {
    const view = renderer();
    for (const style of [0, 1, 2, 3, 4]) {
        const { metadata } = await repository.loadGraphicsSet(style);
        const level = game(metadata.palette);
        level.terrain.set(80, 64, 8, true);
        level.entities = () => [
            { x: 96, y: 64 },
            { x: 0, y: 164 },
        ];
        view.begin(320, 200);
        view.hud(level, null);
        assert.deepEqual(pixel(view.surface, 212, 186), level.palette[7]);
        assert.deepEqual(pixel(view.surface, 213, 186), level.palette[2]);
        assert.deepEqual(pixel(view.surface, 250, 180), level.palette[0]);
        assert.deepEqual(pixel(view.surface, 208, 185), level.palette[3]);
        assert.deepEqual(pixel(view.surface, 215, 178), level.palette[3]);
        assert.deepEqual(pixel(view.surface, 215, 197), level.palette[3]);
        assert.deepEqual(
            pixel(view.surface, 210, 177),
            level.palette[originalPanelColor(210, 177)],
        );
        assert.deepEqual(pixel(view.surface, 32, 176), level.palette[3]);
        assert.deepEqual(pixel(view.surface, 32, 185), level.palette[3]);
        assert.deepEqual(pixel(view.surface, 36, 180), level.palette[3]);
    }
});
