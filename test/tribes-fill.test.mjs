import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import tables from "../src/games/lemmings-2/tables.generated.mjs";
import { TribesFill, pourFiller } from "../src/engines/tribes/physics/fill.mjs";
import { TribesLemming } from "../src/engines/tribes/lemming.mjs";

const cases = JSON.parse(await readFile(new URL("./fixtures/tribes-fill.json", import.meta.url)));

function fixture() {
    const points = new Set();
    const deposits = [];
    const simulation = {
        tables,
        world: { level: { bounds: { left: 0, top: 0, right: 960, bottom: 208 } } },
        terrain: {
            has: (x, y) => points.has(`${x},${y}`),
            depositPixel: (x, y, color) => {
                assert.equal(color, 3);
                deposits.push([x, y]);
                points.add(`${x},${y}`);
            },
        },
        enter: (lemming, state) => {
            lemming.state = state;
        },
    };
    const fill = new TribesFill(simulation);
    simulation.fill = fill;
    return { fill, simulation, points, deposits };
}

test("all fill materials and neighbor patterns match the original two-substep grain update", () => {
    for (const entry of cases) {
        const { fill, points, deposits } = fixture();
        for (const [dx, dy, bit] of [
            [1, 0, 1],
            [1, 1, 2],
            [0, 1, 4],
            [-1, 1, 8],
            [-1, 0, 16],
        ])
            if (entry.mask & bit) points.add(`${200 + dx},${160 + dy}`);
        const system = fill.reserve(entry.kind, entry.direction);
        system.count = 1;
        Object.assign(system.particles[0], { x: 200, y: 160, direction: entry.direction });
        fill.update();
        const { x, y, direction } = system.particles[0];
        assert.deepEqual(
            { phase: system.phase, x, y, direction, deposits },
            entry.expected,
            `${entry.kind}: ${entry.direction}, ${entry.mask}`,
        );
    }
});

test("fill emitters are shared and cannot be reused until presentation retires them", () => {
    const { fill } = fixture();
    const systems = Array.from({ length: 4 }, () => fill.reserve(0, 1));
    assert.ok(systems.every(Boolean));
    assert.equal(fill.reserve(1, -1), null);
    systems[0].phase = "finishing";
    assert.equal(fill.reserve(1, -1), null);
    fill.finishPresentation();
    assert.equal(fill.reserve(1, -1), systems[0]);
});

test("a blocked second source pixel retains the first grain without advancing the count", () => {
    const { fill, points } = fixture();
    const system = fill.reserve(2, -1);
    points.add("200,159");
    assert.equal(fill.emitPair(system, 200, 160, -1), false);
    assert.equal(system.count, 0);
    assert.deepEqual(system.particles[0], { x: 200, y: 160, direction: -1 });
});

test("pouring holds frame four while emitting, then releases an empty blocked emitter", () => {
    const { fill, simulation, points } = fixture();
    const lemming = new TribesLemming(0, 200, 160);
    const system = fill.reserve(0, 1);
    lemming.filling.system = system;
    lemming.animation.frame = 4;
    pourFiller(simulation, lemming);
    assert.equal(system.count, 2);
    assert.equal(lemming.animation.frame, 4);
    system.count = 0;
    points.add("204,152");
    pourFiller(simulation, lemming);
    assert.equal(lemming.animation.frame, 5);
    assert.equal(system.phase, "inactive");
});
