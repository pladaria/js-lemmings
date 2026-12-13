import assert from "node:assert/strict";
import test from "node:test";
import {
    drawIndexedSprite,
    ChroniclesWorldRenderer,
} from "../src/engines/chronicles/graphics/world.mjs";

import { ProjectileKind } from "../src/engines/chronicles/projectiles.mjs";

const image = (color) => ({
    width: 1,
    height: 1,
    pixels: Uint8Array.of(color),
    mask: Uint8Array.of(1),
});

test("sprite clipping preserves skipped pixels, opaque zeroes and submerged bottom rows", () => {
    const source = {
        width: 3,
        height: 3,
        pixels: Uint8Array.of(0, 1, 2, 3, 4, 5, 6, 7, 8),
        mask: Uint8Array.of(1, 1, 1, 1, 0, 1, 1, 1, 1),
    };
    const target = { width: 3, height: 3, pixels: new Uint8Array(9).fill(99) };
    drawIndexedSprite(target, source, -1, -1);
    assert.deepEqual([...target.pixels], [99, 5, 99, 7, 8, 99, 99, 99, 99]);
    target.pixels.fill(99);
    drawIndexedSprite(target, source, 0, 0, { hiddenBottom: 1 });
    assert.deepEqual([...target.pixels], [0, 1, 2, 3, 99, 5, 99, 99, 99]);
    const remap = Uint8Array.from({ length: 32 }, (_, color) => color + 10);
    drawIndexedSprite(target, source, 0, 0, { remap, width: 1, height: 1 });
    assert.equal(target.pixels[0], 10);
});

test("world composition retains original actor selection, effect and creature draw order", () => {
    const banks = new Map([
        [1, [image(1), image(2)]],
        [2, [image(3)]],
        [4, [image(4)]],
    ]);
    const renderer = new ChroniclesWorldRenderer(banks);
    const motion = { x: 0, y: 0, width: 1, height: 1, spriteBank: 4 };
    const selected = { motion, frame: { sprite: 0 } };
    const other = { motion, frame: { sprite: 1 } };
    const remap = Uint8Array.from({ length: 32 }, (_, color) => color + 10);
    const world = {
        level: { tribe: { colorRemap: remap }, palette: new Uint8Array(768) },
        scene: { landscape: { width: 1, height: 1, pixels: Uint8Array.of(9) } },
        lemmings: [selected, other],
        creatures: [],
        motionEffects: { active: [] },
        projectiles: { active: [] },
    };
    const camera = { x: 0, y: 0, width: 1, height: 1 };
    assert.equal(renderer.render(world, camera).pixels[0], 2);
    assert.equal(renderer.render(world, camera, { selectedActor: selected }).pixels[0], 11);
    const effect = {
        x: 0,
        y: 0,
        width: 1,
        height: 1,
        spriteBank: 2,
        frame: { sprite: 0 },
        behindActors: true,
    };
    world.motionEffects.active.push(effect);
    assert.equal(renderer.render(world, camera).pixels[0], 2);
    effect.behindActors = false;
    assert.equal(renderer.render(world, camera).pixels[0], 3);
    world.creatures.push({ motion, frame: { sprite: 0 } });
    assert.equal(renderer.render(world, camera).pixels[0], 4);
    world.projectiles.active.push({
        kind: ProjectileKind.BOMB,
        sprite: 0,
        x: 0,
        y: 0,
        anchorX: 0,
        anchorY: 0,
    });
    assert.equal(renderer.render(world, camera).pixels[0], 3);
});
