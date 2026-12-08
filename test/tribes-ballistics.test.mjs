import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import definition from "../src/games/lemmings-2/configuration.mjs";
import { TribesResources } from "../src/engines/tribes/assets/resources.mjs";
import { TribesSimulation } from "../src/engines/tribes/simulation.mjs";
import {
    launchLemming,
    advanceBallistics,
    traceBallistics,
} from "../src/engines/tribes/physics/ballistics.mjs";
import { TribesLemming } from "../src/engines/tribes/lemming.mjs";

const cases = JSON.parse(await readFile(new URL("./fixtures/tribes-motion.json", import.meta.url)));
const resources = new TribesResources(definition, {
    fetch: async (url) => ({
        ok: true,
        arrayBuffer: async () => new Uint8Array(await readFile(url)).buffer,
    }),
});

async function fixture(entry) {
    const world = await resources.loadLevel(0);
    world.level.dimensions = { width: 1312, height: 384 };
    world.level.bounds = { left: 0, top: 0, right: 960, bottom: 208 };
    world.level.objects = [];
    world.level.cells = Array.from({ length: 82 * 48 }, () => ({
        block: 0,
        flags: 0,
        attributes: 0,
    }));
    const simulation = new TribesSimulation(world, { tables: definition.tables });
    if (entry.pointer)
        Object.assign(simulation.pointer, entry.pointer, { leftPressed: entry.pointer.leftDown });
    if (entry.fan) Object.assign(simulation.fan, entry.fan);
    world.terrain.solid.fill(0);
    for (const [left, top, width, height] of entry.terrain)
        for (let y = top; y < Math.min(top + height, 384); y++)
            world.terrain.solid.fill(1, y * 1312 + left, y * 1312 + Math.min(left + width, 1312));
    for (const [left, top, width, height, kind] of entry.regions ?? [])
        for (let row = top / 8; row < (top + height) / 8; row++)
            for (let column = left / 16; column < (left + width) / 16; column++)
                Object.assign(world.terrain.cellAt(column * 16, row * 8), {
                    flags: kind === "water" ? 0x40 : 0x80,
                    attributes: 0x1000,
                });
    const { start } = entry;
    const lemming = simulation.spawn(start.x, start.y, start.direction ?? 1);
    for (const ability of start.abilities ?? []) lemming.abilities[ability] = true;
    if (start.priorImpulse) simulation.launch(lemming, ...start.priorImpulse);
    simulation.enter(lemming, start.state ?? "walking");
    if (start.bricks !== undefined) lemming.building.bricksLeft = start.bricks;
    if (entry.action?.skill !== undefined) {
        world.level.skills[0] = entry.action.skill;
        world.skillCounts[0] = 20;
        assert.equal(simulation.assignSkill(lemming, 0), entry.assigned ?? true);
        assert.equal(world.skillCounts[0], entry.assigned === false ? 20 : 19);
    } else if (entry.action?.launch) simulation.launch(lemming, ...entry.action.launch);
    let object;
    if (entry.transport) {
        const data = entry.transport;
        object = {
            parameters: Array(8).fill(0),
            transport: {
                part: { x: data.x, y: data.y, frame: 5 },
            },
        };
        simulation.enter(lemming, data.state === 92 ? "suctionTransport" : "grabbed", { object });
    }
    if (entry.action?.object) {
        const { parameters, action } = entry.action.object;
        object = { type: action === 9 ? 12 : 4, parameters, triggered: parameters[0] !== 0 };
        world.collisionObjects.push({ object, action });
        simulation.collideWithObject(lemming, 0);
    }
    return { simulation, lemming, world, object };
}

function snapshot(lemming, object, projectiles) {
    const result = {
        x: lemming.x,
        y: lemming.y,
        direction: lemming.direction,
        state: lemming.stateId,
        frame: lemming.animation.frame,
        fallDistance: lemming.fall.distance,
    };
    if ([1, 65, 134, 135, 136].includes(lemming.stateId)) result.motion = { ...lemming.motion };
    if (lemming.stateId === 45)
        result.roper = {
            mode: { opening: 0, aiming: 1, firing: 2, waiting: 3 }[lemming.roper.mode],
            attemptsLeft: lemming.roper.attemptsLeft,
            firedDirection: lemming.roper.firedDirection,
        };
    if (lemming.stateId === 37) {
        const c = lemming.superLemming.controller;
        result.superControl = {
            phase:
                c.mode === "opening"
                    ? 1
                    : c.mode === "flying"
                      ? c.axis
                      : {
                            looping: 4,
                            landing: 5,
                            descending: 6,
                            touchdown: 7,
                            folding: 8,
                            closing: 9,
                        }[c.mode],
            x: c.x,
            y: c.y,
            vx: c.vx,
            vy: c.vy,
            heading: c.heading,
        };
    }
    if (lemming.stateId === 32) result.polePhase = lemming.pole.phase;
    if ([13, 30].includes(lemming.stateId)) result.rolling = { ...lemming.rolling };
    if (lemming.stateId === 1) result.pose = lemming.jump.pose;
    if (lemming.stateId === 134) result.pose = lemming.hop.pose;
    if ([0, 2].includes(lemming.stateId)) result.turned = lemming.walking.turnedLastTick;
    if (lemming.stateId === 66) result.recoveryLoops = lemming.recovery.loopsLeft;
    if (object) result.objectTriggered = Boolean(object.triggered);
    if (projectiles)
        result.projectiles = projectiles.slots.flatMap((entry, slot) =>
            entry.phase === "inactive"
                ? []
                : [
                      {
                          slot,
                          phase: entry.phase === "held" ? 1 : 4,
                          x: entry.x,
                          y: entry.y,
                          heading: entry.heading,
                      },
                  ],
        );
    return result;
}

// Expected trajectories execute the original PROCESS routines in an offline reference harness.
// No DOS code, CPU emulation or external Python dependency is used by these JavaScript tests.
for (const entry of cases)
    test(`DOS movement reference: ${entry.id}`, async () => {
        const { simulation, lemming, object } = await fixture(entry);
        const projectiles = entry.projectiles ? simulation.projectiles : null;
        assert.deepEqual(
            snapshot(lemming, object, projectiles),
            entry.expected[0],
            "initialization",
        );
        for (let tick = 1; tick < entry.expected.length; tick++) {
            simulation.processLemmings();
            assert.deepEqual(
                snapshot(lemming, object, projectiles),
                entry.expected[tick],
                `update ${tick}`,
            );
        }
    });

test("integer drag and gravity have distinct original phase counters", () => {
    const lemming = new TribesLemming(0, 100, 80);
    launchLemming(lemming, 3, -3, definition.tables.gravityDelays);
    const positions = [];
    for (let tick = 0; tick < 10; tick++) {
        Object.assign(lemming, advanceBallistics(lemming, definition.tables.gravityDelays));
        positions.push([lemming.x, lemming.y, lemming.motion.vx, lemming.motion.vy]);
    }
    assert.deepEqual(positions, [
        [103, 77, 3, -3],
        [106, 74, 3, -2],
        [109, 72, 3, -1],
        [112, 71, 3, 0],
        [115, 71, 3, 1],
        [118, 72, 3, 2],
        [121, 74, 3, 3],
        [124, 77, 2, 3],
        [126, 80, 2, 4],
        [128, 84, 2, 4],
    ]);
});

test("trajectory probes vertical feet before horizontal feet and the head", () => {
    const visits = [];
    const terrain = {
        has: (x, y) => {
            visits.push([x, y]);
            return x === 1 && y === 1;
        },
    };
    assert.deepEqual(traceBallistics(terrain, 0, 0, { x: 2, y: 2 }), {
        x: 1,
        y: 1,
        lastFree: { x: 0, y: 0 },
        kind: "feet",
    });
    assert.deepEqual(visits, [
        [0, 1],
        [1, 1],
    ]);
});

test("a runner can enter an exit between its two horizontal steps", async () => {
    const { simulation, lemming, world } = await fixture({
        terrain: [[0, 160, 1312, 224]],
        start: { x: 200, y: 160, abilities: ["runner"] },
    });
    // Exact point X=9,Y=0 in the 192..207 cell.
    Object.assign(world.terrain.cellAt(201, 160), { flags: 0x11, attributes: 0x3000 });
    simulation.processLemmings();
    assert.equal(lemming.x, 201);
    assert.equal(lemming.state, "exiting");
    assert.equal(simulation.saved, 0);
});
