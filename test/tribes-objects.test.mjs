import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import definition from "../src/games/lemmings-2/configuration.mjs";
import { TribesResources } from "../src/engines/tribes/assets/resources.mjs";
import { TribesSimulation } from "../src/engines/tribes/simulation.mjs";
import { initializeInteractiveObjects } from "../src/engines/tribes/physics/interactive-objects.mjs";

const resources = new TribesResources(definition, {
    fetch: async (url) => ({
        ok: true,
        arrayBuffer: async () => new Uint8Array(await readFile(url)).buffer,
    }),
});

async function fixture() {
    const world = await resources.loadLevel(100);
    world.level.objects = [];
    const simulation = new TribesSimulation(world, { tables: definition.tables });
    for (const cell of world.terrain.cells) Object.assign(cell, { flags: 0, attributes: 0 });
    world.terrain.solid.fill(0);
    return { world, simulation };
}

function object(type, graphic, x = 120, y = 100, parameters = []) {
    return {
        type,
        parameters: Array.from({ length: 8 }, (_, i) => parameters[i] ?? 0),
        parts: [{ x, y, graphic, frame: 0 }],
        triggered: false,
    };
}

test("teleporters finish the source animation before reversing at their paired destination", async () => {
    const { simulation, world } = await fixture();
    const source = object(14, 7);
    const target = object(14, 7, 240, 110, [0, 8, 16]);
    world.objects.push(source, target);
    world.collisionObjects.push({ object: source, action: 12 }, { object: target, action: 12 });
    initializeInteractiveObjects(simulation);
    const lemming = simulation.spawn(120, 100);
    simulation.enter(lemming, "walking");
    simulation.collideWithObject(lemming, 0);
    assert.equal(source.triggered, true);
    for (let tick = 0; tick < 26; tick++) simulation.processLemmings();
    assert.deepEqual([lemming.x, lemming.y, lemming.animation.frame], [120, 100, 26]);
    simulation.processLemmings();
    assert.deepEqual([lemming.x, lemming.y, lemming.animation.frame], [248, 126, 27]);
    assert.equal(target.triggered, true);
    simulation.collideWithObject(lemming, 1);
    assert.equal(lemming.teleport.destination, target);
    for (let tick = 0; tick < 17; tick++) simulation.processLemmings();
    assert.equal(lemming.state, "teleporting");
    simulation.processLemmings();
    assert.deepEqual([lemming.state, lemming.x, lemming.y], ["walking", 249, 126]);
});

test("a valve button toggles only its registered valve and remains busy for nine frames", async () => {
    const { simulation, world } = await fixture();
    const oneShot = object(12, 0, 0, 0, [0, 0, 0, 2]);
    const valve = object(12, 0, 0, 0, [255, 0, 0, 0, 0x8000, 0x2002]);
    const button = object(13, 0);
    world.objects.push(oneShot, valve, button);
    world.collisionObjects.push({ object: button, action: 10 });
    initializeInteractiveObjects(simulation);
    const lemming = simulation.spawn(120, 100);
    simulation.enter(lemming, "walking");
    simulation.collideWithObject(lemming, 0);
    assert.equal(valve.triggered, false);
    assert.equal(valve.parts[0].graphic, 0x8000);
    simulation.collideWithObject(lemming, 0);
    assert.equal(valve.parameters[0], 0);
    for (let tick = 0; tick < 8; tick++) simulation.processLemmings();
    assert.equal(button.parameters[1], 1);
    simulation.processLemmings();
    assert.equal(button.parameters[1], 0);
    assert.equal(lemming.x, 121);
    simulation.collideWithObject(lemming, 0);
    assert.equal(valve.triggered, true);
    assert.equal(valve.parts[0].graphic, 0x2002);
});

test("spring collision arms, oscillates for twenty updates and then retracts", async () => {
    const { simulation, world } = await fixture();
    const spring = object(10, 3, 120, 100, [0, 0, 3, 5, 128]);
    world.objects.push(spring);
    world.collisionObjects.push({ object: spring, action: 7 });
    initializeInteractiveObjects(simulation);
    const lemming = simulation.spawn(120, 100);
    simulation.collideWithObject(lemming, 0);
    assert.equal(spring.springState, 2);
    for (let tick = 0; tick < 3; tick++) simulation.updateCollisionObjects();
    assert.equal(spring.springState, 3);
    assert.equal(spring.springTimer, 20);
    simulation.collideWithObject(lemming, 0);
    assert.equal(lemming.state, "springCaught");
    assert.equal(lemming.animation.sprite, 128);
    for (let tick = 0; tick < 19; tick++) simulation.updateCollisionObjects();
    assert.equal(spring.springState, 3);
    simulation.updateCollisionObjects();
    assert.equal(spring.springState, 4);
    simulation.collideWithObject(simulation.spawn(130, 100), 0);
    assert.equal(spring.springState, 5);
    for (let tick = 0; tick < 50 && spring.springState !== 1; tick++)
        simulation.updateCollisionObjects();
    assert.equal(spring.springState, 1);
});

test("backward object animation wraps on frame zero, retaining the zero return value", async () => {
    const { simulation } = await fixture();
    const spring = object(10, 3);
    spring.parts[0].frame = 1;
    assert.equal(simulation.animateObject(spring, -1), true);
    assert.equal(spring.parts[0].frame, 12);
    assert.equal(spring.lastAnimationValue, 0);
});
