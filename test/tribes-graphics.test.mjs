import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import definition from "../src/games/lemmings-2/configuration.mjs";
import { TribesResources } from "../src/engines/tribes/assets/resources.mjs";
import { TribesSimulation } from "../src/engines/tribes/simulation.mjs";
import { IndexedSurface } from "../src/engines/tribes/graphics/indexed-surface.mjs";
import { TribesGameplayGraphics } from "../src/engines/tribes/graphics/gameplay.mjs";
import { TribesLemmingGraphics } from "../src/engines/tribes/graphics/lemmings.mjs";

const resources = new TribesResources(definition, {
    fetch: async (url) => ({
        ok: true,
        arrayBuffer: async () => new Uint8Array(await readFile(url)).buffer,
    }),
});

test("the original playfield, icons, counters and pointer compose into exactly 320x200 pixels", async () => {
    const world = await resources.loadLevel(0);
    const simulation = new TribesSimulation(world, { tables: definition.tables });
    const art = await resources.loadInterface();
    const graphics = new TribesGameplayGraphics(world.common, art, definition.tables);
    for (let tick = 0; tick < 60; tick++) simulation.update();
    const frame = graphics.draw(simulation, { pointer: { x: 160, y: 80 } });
    assert.equal(frame.width, 320);
    assert.equal(frame.height, 200);
    assert.equal(frame.pixels.length, 64000);
    assert.ok(frame.pixels.subarray(0, 320 * 160).some((color) => color !== 0));
    assert.ok(frame.pixels.subarray(320 * 160).some((color) => color >= 128));
    assert.deepEqual(frame.pixels.subarray(320 * 160), graphics.panel.pixels);
});

test("a trap retains the previous optimized walking pose until removal", async () => {
    const world = await resources.loadLevel(99);
    const simulation = new TribesSimulation(world, { tables: definition.tables });
    const lemming = simulation.spawn(100, 100, -1);
    simulation.enter(lemming, "walking");
    lemming.animation.frame = 15;
    simulation.enter(lemming, "trapCaught");
    const graphics = new TribesLemmingGraphics(world.common, definition.tables);
    const frame = new IndexedSurface();
    graphics.draw(frame, lemming);
    assert.ok(frame.pixels.some((color) => color !== 0));
});

test("the teleporter arrival's retained extra frame is blank without changing its timing", async () => {
    const world = await resources.loadLevel(107);
    const simulation = new TribesSimulation(world, { tables: definition.tables });
    const lemming = simulation.spawn(100, 100);
    simulation.enter(lemming, "teleporting", { object: world.objects[0] });
    Object.assign(lemming.animation, { frame: 27 });
    lemming.teleport.arriving = true;
    const graphics = new TribesLemmingGraphics(world.common, definition.tables);
    const frame = new IndexedSurface();
    graphics.draw(frame, lemming);
    assert.equal(
        frame.pixels.some((color) => color !== 0),
        false,
    );
    assert.equal(lemming.animation.frame, 27);
});

test("laser artwork uses INTERN 16 while its terrain cut remains MASKS 9", async () => {
    const world = await resources.loadLevel(11);
    const simulation = new TribesSimulation(world, { tables: definition.tables });
    const lemming = simulation.spawn(100, 100);
    simulation.enter(lemming, "lasering");
    lemming.laser.beam = { x: 100, y: 80, length: 3, frame: 3 };
    const graphics = new TribesLemmingGraphics(world.common, definition.tables);
    const frame = new IndexedSurface();
    graphics.drawEffects(frame, lemming);
    assert.ok(frame.pixels.some((color) => color !== 0));
    assert.equal(world.common.masks.animations[9].length, 1);
    assert.equal(world.common.internal.animations[16].length, 4);
});

function assertHatchPixels(world, part, frame) {
    const animation = world.style.animations[part.graphic & 255];
    const expected = new Uint8Array(animation.width * 16);
    const left = part.x & ~15,
        top = part.y & ~7;
    for (let y = 0; y < animation.height * 8; y++) {
        for (let tile = 0; tile < animation.width; tile++) {
            const block = animation.frames[frame][(y >> 3) * animation.width + tile];
            expected.set(
                world.style.blocks[block].pixels.subarray((y & 7) * 16, (y & 7) * 16 + 16),
                tile * 16,
            );
        }
        const start = world.terrain.index(left, top + y);
        assert.deepEqual(
            world.terrain.pixels.subarray(start, start + expected.length),
            expected,
            `Style ${world.level.style}, hatch frame ${frame}, row ${y}`,
        );
    }
}

test("all twelve tribes paint every original hatch pose and keep the open pose until restart", async () => {
    for (let tribe = 0; tribe < 12; tribe++) {
        const world = await resources.loadLevel(tribe * 10);
        const simulation = new TribesSimulation(world, { tables: definition.tables });
        let part = simulation.entrances[0].parts[0];
        assertHatchPixels(world, part, 0);
        for (let tick = 0; tick < 20; tick++) simulation.update();
        assertHatchPixels(world, part, 0);
        const last = definition.tables.entrances[tribe].frames - 1;
        for (let frame = 1; frame <= last; frame++) {
            simulation.update();
            assert.equal(part.frame, frame);
            assertHatchPixels(world, part, frame);
            if (frame === 1) {
                simulation.update({ paused: true });
                assert.equal(part.frame, frame);
                assertHatchPixels(world, part, frame);
            }
        }
        simulation.update();
        assert.equal(simulation.entrancesOpen, true);
        simulation.update({ fastForward: true });
        assertHatchPixels(world, part, last);
        simulation.restart();
        part = simulation.entrances[0].parts[0];
        assert.equal(part.frame, 0);
        assertHatchPixels(world, part, 0);
    }
});

test("fast-forward presents the advanced hatch pose without changing the original opening time", async () => {
    const world = await resources.loadLevel(0);
    const simulation = new TribesSimulation(world, { tables: definition.tables });
    const part = simulation.entrances[0].parts[0];
    for (let frame = 0; frame < 6; frame++) simulation.update({ fastForward: true });
    assert.equal(simulation.entranceDelay, 2);
    assertHatchPixels(world, part, 0);
    for (const frame of [1, 4, 7, 9]) {
        simulation.update({ fastForward: true });
        assert.equal(part.frame, frame);
        assertHatchPixels(world, part, frame);
    }
    assert.equal(simulation.ticks, 30);
    assert.equal(simulation.entrancesOpen, true);
});
