import assert from "node:assert/strict";
import { test } from "node:test";

import { Renderer } from "../src/engines/classic/graphics/renderer.mjs";
import { Terrain } from "../src/engines/classic/graphics/terrain.mjs";

import { definition, main, repository } from "./helpers.mjs";

function renderer() {
    return new Renderer({ width: 320, height: 200, getContext: () => ({}) }, main, definition);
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

test("fast forward shows two white triangles at the top right and blinks in real time", async () => {
    const view = renderer();
    view.present = () => {};
    const { metadata } = await repository.loadGraphicsSet(0);
    const level = { ...game(metadata.palette), objects: [], select: () => null };
    const pointer = { x: -100, y: -100 };
    view.game(level, pointer);
    const normal = view.surface.rgba.slice();
    view.game(level, pointer, { fastForward: true, elapsed: 0 });
    const visible = view.surface.rgba.slice();
    for (const [x, y] of [
        [300, 6],
        [300, 16],
        [305, 11],
        [308, 6],
        [313, 11],
    ])
        assert.deepEqual(pixel(view.surface, x, y), [255, 255, 255]);
    for (const [x, y] of [
        [299, 11],
        [306, 11],
        [307, 11],
        [314, 11],
        [305, 6],
    ])
        assert.deepEqual(pixel(view.surface, x, y), [0, 0, 0]);
    for (const elapsed of [299, 600]) {
        view.game(level, pointer, { fastForward: true, elapsed });
        assert.deepEqual(view.surface.rgba, visible);
    }
    for (const elapsed of [300, 599]) {
        view.game(level, pointer, { fastForward: true, elapsed });
        assert.deepEqual(view.surface.rgba, normal);
    }
    view.game(level, pointer, { fastForward: false, elapsed: 600 });
    assert.deepEqual(view.surface.rgba, normal);
});

// Original copy routine 57d1 writes the four panel planes without rearranging them.
function originalPanelColor(x, y) {
    const byte = (y - 160) * 40 + (x >>> 3),
        bit = 128 >>> (x & 7);
    let color = 0;
    for (let plane = 0; plane < 4; plane++)
        if (main[6].data[plane * 1600 + byte] & bit) color |= 1 << plane;
    return color;
}

test("compatible VGA icons and font match the original MAIN block 6", async () => {
    const view = renderer();
    for (const style of [0, 1, 2, 3, 4, 0]) {
        const { metadata } = await repository.loadGraphicsSet(style);
        const level = game(metadata.palette);
        assert.deepEqual(level.palette[4], [178, 178, 0]);
        const palette = level.palette;
        const original = JSON.stringify(level.palette);
        view.begin(320, 200);
        view.hud(level, null);
        for (let y = 185; y < 200; y++) {
            for (let x = 0; x < 208; x++) {
                if (x === 32 || x === 47 || (y === 199 && x >= 32 && x <= 47)) continue;
                assert.deepEqual(
                    pixel(view.surface, x, y),
                    palette[originalPanelColor(x, y)],
                    `Style ${style}, toolbar pixel ${x},${y}`,
                );
            }
        }
        // Routine 7708 copies O's planes to display planes 0, 1 and 3.
        const glyph = 6400 + 576 + ("O".charCodeAt(0) - 65) * 48;
        for (let y = 0; y < 16; y++) {
            for (let x = 0; x < 8; x++) {
                const bit = 128 >>> x;
                let color = 0;
                if (main[6].data[glyph + y] & bit) color |= 1;
                if (main[6].data[glyph + 16 + y] & bit) color |= 2;
                if (main[6].data[glyph + 32 + y] & bit) color |= 8;
                assert.deepEqual(pixel(view.surface, 112 + x, 160 + y), palette[color]);
            }
        }
        assert.equal(JSON.stringify(level.palette), original);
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
        assert.deepEqual(pixel(view.surface, 213, 186), level.palette[7]);
        assert.deepEqual(pixel(view.surface, 214, 186), level.palette[2]);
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

test("the 24-pixel minimap viewport touches both edges at the camera limits", async () => {
    const view = renderer();
    const { metadata } = await repository.loadGraphicsSet(0);
    const level = game(metadata.palette);
    level.terrain.set(1648, 64, 8, true);
    level.entities = () => [{ x: 1632, y: 64 }];
    for (const [camera, left, right] of [
        [16, 208, 231],
        [1280, 288, 311],
    ]) {
        level.view = camera;
        view.begin(320, 200);
        view.hud(level, null);
        for (let x = left; x <= right; x++) {
            assert.deepEqual(pixel(view.surface, x, 178), level.palette[3]);
            assert.deepEqual(pixel(view.surface, x, 197), level.palette[3]);
        }
        for (let y = 178; y < 198; y++) {
            assert.deepEqual(pixel(view.surface, left, y), level.palette[3]);
            assert.deepEqual(pixel(view.surface, right, y), level.palette[3]);
        }
        if (camera === 1280) assert.deepEqual(pixel(view.surface, left - 1, 178), level.palette[0]);
        if (camera === 16) {
            assert.deepEqual(pixel(view.surface, right + 1, 178), level.palette[0]);
            assert.deepEqual(pixel(view.surface, 311, 186), level.palette[7]);
            assert.deepEqual(pixel(view.surface, 310, 186), level.palette[2]);
        }
    }
});

test("pause uses HUD font colors without changing the landscape palette", async () => {
    const view = renderer();
    view.present = () => {};
    for (const style of [0, 4]) {
        const { metadata } = await repository.loadGraphicsSet(style);
        const level = { ...game(metadata.palette), objects: [], paused: true, select: () => null };
        const original = JSON.stringify(level.palette);
        view.game(level, { x: -100, y: -100 });
        const palette = level.palette;
        const glyph = 6400 + 576 + ("P".charCodeAt(0) - 65) * 48;
        let brightPixels = 0;
        for (let y = 0; y < 16; y++) {
            for (let x = 0; x < 8; x++) {
                const bit = 128 >>> x;
                let color = 0;
                if (main[6].data[glyph + y] & bit) color |= 1;
                if (main[6].data[glyph + 16 + y] & bit) color |= 2;
                if (main[6].data[glyph + 32 + y] & bit) color |= 8;
                assert.deepEqual(pixel(view.surface, 136 + x, 80 + y), palette[color]);
                if (color === 3) brightPixels++;
            }
        }
        assert.ok(brightPixels > 0);
        assert.equal(JSON.stringify(level.palette), original);
    }
});
