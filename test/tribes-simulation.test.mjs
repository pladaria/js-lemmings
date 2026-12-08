import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import definition from "../src/games/lemmings-2/configuration.mjs";
import { TribesResources } from "../src/engines/tribes/assets/resources.mjs";
import {
    TribesSimulation,
    matchesCollisionPoint,
    stateAllowsSkill,
} from "../src/engines/tribes/simulation.mjs";
import { TribesRandom } from "../src/engines/tribes/random.mjs";
import { IndexedSurface } from "../src/engines/tribes/graphics/indexed-surface.mjs";
import { TribesLemmingGraphics } from "../src/engines/tribes/graphics/lemmings.mjs";

const resources = new TribesResources(definition, {
    fetch: async (url) => {
        const bytes = await readFile(url);
        return {
            ok: true,
            arrayBuffer: async () =>
                bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
        };
    },
});

async function fixture(number = 0, population = 60) {
    const world = await resources.loadLevel(number);
    const simulation = new TribesSimulation(world, { tables: definition.tables, population });
    return { world, simulation };
}

function standOnFloor(world, y = 100) {
    world.terrain.solid.fill(0);
    world.terrain.pixels.fill(0);
    for (let row = y; row < world.terrain.height; row++) {
        world.terrain.solid.fill(1, row * world.terrain.width, (row + 1) * world.terrain.width);
        world.terrain.pixels.fill(5, row * world.terrain.width, (row + 1) * world.terrain.width);
    }
    for (const cell of world.terrain.cells) {
        cell.flags = 0;
        cell.attributes = 0;
    }
    world.terrain.captureBackground();
}

test("the original hatch wait, opening and release interval spawn a falling lemming", async () => {
    const { simulation } = await fixture(0, 1);
    for (let tick = 0; tick < 20; tick++) simulation.update();
    assert.equal(simulation.entrancesOpen, false);
    assert.equal(simulation.entrances[0].parts[0].frame, 0);
    for (let tick = 0; tick < 10; tick++) simulation.update();
    assert.equal(simulation.entrancesOpen, true);
    assert.equal(simulation.entrances[0].parts[0].frame, 9);
    for (let tick = 0; tick < 20; tick++) simulation.update();
    assert.equal(simulation.lemmings.length, 0);
    simulation.update();
    assert.equal(simulation.lemmings.length, 1);
    assert.equal(simulation.lemmings[0].state, "falling");
    assert.equal(simulation.lemmings[0].x, 86);
    assert.equal(simulation.lemmings[0].y, 35);
    assert.equal(simulation.lemmings[0].fall.distance, 3);
});

test("pause and original fast-forward preserve simulation update ordering", async () => {
    const { simulation, world } = await fixture();
    simulation.update({ paused: true, fastForward: true });
    assert.equal(simulation.ticks, 0);
    assert.equal(simulation.entranceDelay, 20);
    for (let frame = 0; frame < 5; frame++) simulation.update({ fastForward: true });
    assert.equal(simulation.ticks, 15);
    assert.equal(simulation.entranceDelay, 5);
    assert.equal(world.timeSeconds, 299);
});

test("level bounds, rather than the allocated bitmap, remove out-of-range lemmings", async () => {
    const { simulation } = await fixture(0);
    assert.deepEqual(simulation.limits, { left: 16, right: 336, top: 16, bottom: 184 });
    for (const [x, y, active] of [
        [16, 50, false],
        [17, 50, true],
        [336, 50, false],
        [100, 16, false],
        [100, 184, true],
        [100, 185, false],
    ]) {
        const lemming = simulation.spawn(x, y);
        simulation.checkCollisions(lemming);
        assert.equal(lemming.active, active, `${x},${y}`);
    }
});

test("permanent skills preserve shrugs and reject duplicates without consuming stock", async () => {
    const { simulation, world } = await fixture();
    standOnFloor(world);
    const lemming = simulation.spawn(100, 100);
    simulation.enter(lemming, "builderShrug");
    lemming.animation.frame = 5;
    assert.equal(simulation.assignSkill(lemming, 0), true);
    assert.equal(lemming.abilities.climber, true);
    assert.equal(lemming.state, "builderShrug");
    assert.equal(lemming.animation.frame, 5);
    assert.equal(world.skillCounts[0], 19);
    assert.equal(simulation.assignSkill(lemming, 0), false);
    assert.equal(world.skillCounts[0], 19);
    assert.equal(simulation.assignSkill(lemming, 4), true);
    assert.equal(lemming.state, "building");
    assert.equal(lemming.building.bricksLeft, 12);
    assert.equal(simulation.assignSkill(lemming, 4), false);
    assert.equal(world.skillCounts[4], 19);
});

test("runner assignment preserves actions and retained fall distance", async () => {
    const { simulation, world } = await fixture();
    standOnFloor(world);
    world.level.skills[0] = 2;
    const lemming = simulation.spawn(100, 100);
    simulation.enter(lemming, "builderShrug");
    lemming.animation.frame = 5;
    lemming.fall.distance = 12;
    assert.equal(simulation.assignSkill(lemming, 0), true);
    assert.equal(lemming.state, "builderShrug");
    assert.equal(lemming.animation.frame, 5);
    assert.equal(simulation.assignSkill(lemming, 0), false);
    assert.equal(world.skillCounts[0], 19);
    simulation.enter(lemming, "walking");
    assert.equal(lemming.state, "running");
    assert.equal(lemming.fall.distance, 12);
    simulation.processLemmings();
    assert.equal(lemming.x, 102);
});

test("one-shot launchers rearm only after their animation completes", async () => {
    const { simulation, world } = await fixture(20);
    const { object } = world.collisionObjects[0];
    const lemming = simulation.spawn(300, 100);
    assert.equal(object.triggered, false);
    simulation.collideWithObject(lemming, 0);
    assert.equal(object.triggered, true);
    assert.equal(lemming.state, "launched");
    assert.equal(lemming.motion.vx, -8);
    lemming.motion.vx = 0;
    simulation.collideWithObject(lemming, 0);
    assert.equal(lemming.motion.vx, 0);
    simulation.paused = true;
    simulation.updateCollisionObjects();
    assert.equal(object.parts[0].frame, 0);
    assert.equal(object.triggered, true);
    simulation.paused = false;
    for (let tick = 0; tick < 10; tick++) simulation.updateCollisionObjects();
    assert.equal(object.triggered, true);
    simulation.updateCollisionObjects();
    assert.equal(object.parts[0].frame, 0);
    assert.equal(object.triggered, false);
    simulation.collideWithObject(lemming, 0);
    assert.equal(lemming.motion.vx, -8);
});

test("continuous Sports launchers remain enabled across animation wraps", async () => {
    const { simulation, world } = await fixture(110);
    const { object } = world.collisionObjects[1];
    assert.equal(object.triggered, true);
    for (let tick = 0; tick < 6; tick++) simulation.updateCollisionObjects();
    assert.equal(object.parts[0].frame, 0);
    assert.equal(object.triggered, true);
    simulation.restart();
    assert.equal(world.collisionObjects[1].object.triggered, true);
});

test("trampolines wait for their animation to finish before accepting another actor", async () => {
    const { simulation, world } = await fixture(22);
    const { object } = world.collisionObjects[0];
    const lemming = simulation.spawn(300, 100);
    simulation.collideWithObject(lemming, 0);
    assert.equal(object.parts[0].frame, 0);
    assert.equal(object.triggered, true);
    for (let tick = 0; tick < 5; tick++) simulation.updateCollisionObjects();
    assert.equal(object.triggered, true);
    simulation.updateCollisionObjects();
    assert.equal(object.parts[0].frame, 0);
    assert.equal(object.triggered, false);
});

test("skill permissions distinguish airborne assignments and empty inventory", async () => {
    const { simulation, world } = await fixture();
    const lemming = simulation.spawn(100, 50);
    assert.equal(simulation.assignSkill(lemming, 4), false);
    assert.equal(simulation.assignSkill(lemming, 1), true);
    assert.equal(lemming.state, "falling");
    assert.equal(lemming.abilities.floater, true);
    world.skillCounts[0] = 0;
    assert.equal(simulation.assignSkill(lemming, 0), false);
    assert.equal(stateAllowsSkill(definition.tables, 94, 24), false);
    assert.equal(stateAllowsSkill(definition.tables, 123, 19), true);
});

test("blocker fields reject overlap and retain the center direction", async () => {
    const { simulation, world } = await fixture();
    standOnFloor(world);
    const blocker = simulation.spawn(100, 100);
    simulation.enter(blocker, "walking");
    assert.equal(simulation.assignSkill(blocker, 3), true);
    const left = simulation.spawn(96, 100);
    const right = simulation.spawn(104, 100, -1);
    simulation.checkCollisions(left);
    simulation.checkCollisions(right);
    assert.equal(left.direction, -1);
    assert.equal(right.direction, 1);
    simulation.enter(left, "walking");
    assert.equal(simulation.assignSkill(left, 3), false);
    assert.equal(world.skillCounts[3], 19);
    simulation.enter(blocker, "walking");
    assert.equal(
        simulation.blockerGrid.some((value) => value !== 0),
        false,
    );
});

test("cursor hit rectangles and overlapping-actor selection follow the original scan", async () => {
    const { simulation, world } = await fixture();
    standOnFloor(world);
    const walker = simulation.spawn(100, 100);
    simulation.enter(walker, "walking");
    const builder = simulation.spawn(100, 100);
    simulation.enter(builder, "building");
    assert.deepEqual(simulation.lemmingsAt(98, 90), [walker]);
    assert.deepEqual(simulation.lemmingsAt(106, 100), [walker]);
    assert.deepEqual(simulation.lemmingsAt(97, 90), [builder]);
    assert.deepEqual(simulation.lemmingsAt(107, 100), [builder]);
    assert.deepEqual(simulation.lemmingsAt(100, 101), []);
    assert.equal(simulation.assignSkillAt(100, 95, 4), walker);
    assert.equal(world.skillCounts[4], 19);
    assert.equal(simulation.assignSkillAt(100, 95, 4), null);
    assert.equal(world.skillCounts[4], 19);
});

test("collision cells encode an exact point or an inclusive distance", () => {
    // Classic exit: X=10 and Y=0 within its 16x8 cell, exact-match selector.
    const cell = { attributes: 0x5000, flags: 0x11 };
    assert.equal(matchesCollisionPoint(cell, 282, 120), true);
    assert.equal(matchesCollisionPoint(cell, 281, 120), false);
    assert.equal(matchesCollisionPoint(cell, 282, 121), false);
    cell.flags = 0x21;
    assert.equal(matchesCollisionPoint(cell, 280, 122), true);
    assert.equal(matchesCollisionPoint(cell, 279, 122), false);
    cell.flags = 0x31;
    assert.equal(matchesCollisionPoint(cell, 278, 124), true);
    assert.equal(matchesCollisionPoint(cell, 277, 124), false);
});

test("rescue counts increase only when the exit animation ends", async () => {
    const { simulation } = await fixture();
    const lemming = simulation.spawn(282, 120);
    simulation.checkCollisions(lemming);
    assert.equal(lemming.state, "exiting");
    assert.equal(simulation.saved, 0);
    const frames = simulation.animationLength(lemming);
    for (let tick = 0; tick < frames - 1; tick++) simulation.processLemmings();
    assert.equal(lemming.active, true);
    simulation.processLemmings();
    assert.equal(lemming.active, false);
    assert.equal(simulation.saved, 1);
    simulation.processLemmings();
    assert.equal(simulation.saved, 1);
});

test("bomb assignment keeps walking until expiry and pause holds the timer", async () => {
    const { simulation, world } = await fixture();
    standOnFloor(world);
    const lemming = simulation.spawn(100, 100);
    simulation.enter(lemming, "walking");
    assert.equal(simulation.assignSkill(lemming, 2), true);
    assert.equal(lemming.state, "walking");
    simulation.update({ paused: true });
    assert.equal(lemming.bomb.ticksLeft, 75);
    for (let frame = 0; frame < 24; frame++) simulation.update({ fastForward: true });
    assert.equal(lemming.bomb.ticksLeft, 3);
    simulation.update({ fastForward: true });
    assert.equal(lemming.state, "exploding");
    assert.equal(lemming.animation.frame, 0);
    assert.equal(lemming.bomb.ticksLeft, null);
});

test("airborne Classic bombers skip the crater and keep their old visual metadata", async () => {
    const { simulation, world } = await fixture();
    const lemming = simulation.spawn(100, 50);
    lemming.fall.distance = 1;
    const sprite = lemming.animation.sprite;
    const offsetX = lemming.animation.offsetX;
    assert.equal(simulation.assignSkill(lemming, 2), true);
    simulation.advanceBombTimers(75);
    assert.equal(lemming.state, "exploding");
    assert.equal(lemming.animation.frame, 16);
    assert.equal(lemming.animation.hidden, true);
    assert.equal(lemming.animation.sprite, sprite);
    assert.equal(lemming.animation.offsetX, offsetX);
    const pixels = world.terrain.pixels.slice();
    simulation.processLemmings();
    assert.equal(lemming.animation.frame, 17);
    assert.deepEqual(world.terrain.pixels, pixels);
});

test("nuke stops the release and arms one active lemming per simulation step", async () => {
    const { simulation, world } = await fixture();
    standOnFloor(world);
    for (const x of [70, 90, 110]) {
        const lemming = simulation.spawn(x, 100);
        simulation.enter(lemming, "walking");
    }
    simulation.nuke();
    simulation.update();
    assert.deepEqual(
        simulation.lemmings.map((lemming) => lemming.bomb.ticksLeft),
        [74, null, null],
    );
    simulation.update();
    assert.deepEqual(
        simulation.lemmings.map((lemming) => lemming.bomb.ticksLeft),
        [73, 74, null],
    );
    assert.equal(simulation.lemmings.length, 3);
});

test("a roper reserves aiming exclusively without consuming a second actor’s stock", async () => {
    const { simulation, world } = await fixture(10);
    const lemming = simulation.spawn(100, 100);
    simulation.enter(lemming, "walking");
    const slot = 0;
    world.level.skills[slot] = 45;
    const stock = world.skillCounts[slot];
    assert.equal(simulation.assignSkill(lemming, slot), true);
    assert.equal(lemming.state, "roping");
    const other = simulation.spawn(120, 100);
    simulation.enter(other, "walking");
    assert.equal(simulation.assignSkill(other, slot), false);
    assert.equal(world.skillCounts[slot], stock - 1);
});

test("attractors use persistent randomness before collision point matching", async () => {
    const { simulation, world } = await fixture();
    standOnFloor(world);
    const random = new TribesRandom(definition.tables.randomSeed);
    assert.deepEqual(
        Array.from({ length: 5 }, () => random.next()),
        [18004, 36173, 59146, 56859, 13648],
    );
    const lemming = simulation.spawn(100, 100);
    simulation.enter(lemming, "walking");
    // The point deliberately fails. The attractor branch still runs first.
    const cell = world.terrain.cellAt(100, 100);
    cell.flags = 0x2010;
    for (let attempt = 0; attempt < 4; attempt++) {
        simulation.checkCollisions(lemming);
        assert.equal(lemming.state, "walking");
    }
    simulation.checkCollisions(lemming);
    assert.equal(lemming.state, "stunned");
    const seed = simulation.random.seed;
    simulation.restart();
    assert.equal(simulation.random.seed, seed);
});

test("platformers resume from their shrug with twelve bricks and skip the opening", async () => {
    const { simulation, world } = await fixture();
    standOnFloor(world);
    world.level.skills[0] = 34;
    for (const direction of [-1, 1]) {
        const lemming = simulation.spawn(100, 100, direction);
        simulation.enter(lemming, "platformerShrug");
        assert.equal(simulation.assignSkill(lemming, 0), true);
        assert.equal(lemming.animation.frame, 21);
        assert.equal(lemming.building.bricksLeft, 12);
        assert.equal(lemming.animation.offsetX, direction < 0 ? -6 : -9);
        assert.equal(lemming.y, 100);
    }
});

test("walking has sixteen original poses and permanent skills swap color roles", async () => {
    const { simulation, world } = await fixture();
    const graphics = new TribesLemmingGraphics(world.common, definition.tables);
    assert.equal(definition.tables.walkingPoses.flat().filter(Boolean).length, 415);
    const lemming = simulation.spawn(102, 100);
    simulation.enter(lemming, "walking");
    const surface = new IndexedSurface(12, 14);
    graphics.draw(surface, lemming, 96, 88);
    // Pose zero: the first plane writes green hair at y=1 and y=2.
    assert.equal(surface.pixels[3 * 12 + 4], 2);
    assert.equal(surface.pixels[4 * 12 + 4], 2);
    assert.equal(surface.pixels.filter(Boolean).length, 23);
    lemming.abilities.climber = true;
    surface.clear();
    graphics.draw(surface, lemming, 96, 88);
    assert.equal(surface.pixels[3 * 12 + 4], 1);
    assert.equal(surface.pixels.filter(Boolean).length, 23);
    simulation.enter(lemming, "building");
    surface.clear();
    graphics.draw(surface, lemming, 96, 88);
    assert.ok(surface.pixels.some((pixel) => pixel >= 148));
    assert.equal(
        surface.pixels.some((pixel) => pixel > 0 && pixel < 148),
        false,
    );
});

test("explosion particles retain opaque black and the original palette sequence", async () => {
    const { simulation, world } = await fixture();
    const graphics = new TribesLemmingGraphics(world.common, definition.tables);
    const lemming = simulation.spawn(160, 130);
    simulation.enter(lemming, "exploding");
    lemming.animation.hidden = true;
    const surface = new IndexedSurface(320, 160);
    for (let frame = 16; frame < 69; frame++) {
        lemming.animation.frame = frame;
        surface.clear(255);
        graphics.drawEffects(surface, lemming);
        assert.ok(surface.pixels.some((pixel) => pixel !== 255));
        if (frame === 17) {
            assert.equal(surface.pixels[30 * 320 + 108], 0);
            assert.equal(surface.pixels[83 * 320 + 137], 1);
        } else if (frame === 18) {
            assert.equal(surface.pixels[37 * 320 + 113], 0);
        }
    }
});

test("all ten Classic levels run without skills until completion", async () => {
    for (let number = 0; number < 10; number++) {
        const { simulation, world } = await fixture(number);
        const graphics = new TribesLemmingGraphics(world.common, definition.tables);
        const surface = new IndexedSurface(320, 160);
        const maximumTicks = world.timeSeconds * 15;
        while (!simulation.ended && simulation.ticks < maximumTicks) {
            simulation.update();
            const origin = world.viewportOrigin;
            for (const lemming of simulation.lemmings) {
                assert.ok(Number.isInteger(lemming.x) && Number.isInteger(lemming.y));
                graphics.draw(surface, lemming, origin.x, origin.y);
            }
        }
        assert.equal(simulation.ended, true, `Classic ${number + 1}`);
        assert.equal(simulation.lemmings.length, 60);
    }
});
