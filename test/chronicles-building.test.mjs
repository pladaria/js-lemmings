import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesCollisionMap } from "../src/engines/chronicles/collision.mjs";
import {
    ActionColumnRule,
    checkActionColumn,
} from "../src/engines/chronicles/physics/action-columns.mjs";
import { canBuild, ConstructionSlope } from "../src/engines/chronicles/physics/building.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-action-columns.json", import.meta.url)),
);
const rules = [
    ActionColumnRule.CLEAR,
    ActionColumnRule.DIGGABLE,
    ActionColumnRule.SOLID_OR_WATER,
    ActionColumnRule.SOLID,
    ActionColumnRule.EMPTY,
];
const slopes = new Map([
    [6, ConstructionSlope.UPWARD],
    [11, ConstructionSlope.VERTICAL],
    [12, ConstructionSlope.LEVEL],
    [13, ConstructionSlope.DOWNWARD],
]);
const snapshot = ({ allowed, fallCounter = 7 }) => [Number(allowed), fallCounter];

test("all five action footprint rules match 2,400 original DOS calls", () => {
    const collisions = new ChroniclesCollisionMap(reference.width, reference.height);
    for (const scenario of reference.cases) {
        collisions.cells.set(reference.geometries[scenario.index]);
        const lemming = { origin: scenario, motion: { height: 16 } };
        assert.deepEqual(
            snapshot(
                checkActionColumn(
                    lemming,
                    collisions,
                    scenario.dx,
                    scenario.dy,
                    scenario.height,
                    rules[scenario.rule],
                ),
            ),
            scenario.result,
            JSON.stringify(scenario),
        );
    }
});

test("four construction slopes match 960 original DOS clearance checks", () => {
    const collisions = new ChroniclesCollisionMap(reference.width, reference.height);
    for (const scenario of reference.builds) {
        collisions.cells.set(reference.geometries[scenario.index]);
        const lemming = {
            origin: scenario,
            motion: { height: 16 },
            direction: scenario.right ? 1 : -1,
        };
        assert.deepEqual(
            snapshot(canBuild(lemming, collisions, slopes.get(scenario.state))),
            scenario.result,
            JSON.stringify(scenario),
        );
    }
});
