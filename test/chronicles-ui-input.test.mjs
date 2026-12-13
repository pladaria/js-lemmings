import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { actorAtPointer, toolbarAtPointer } from "../src/engines/chronicles/input/hit-testing.mjs";
import {
    directionAtPointer,
    initialToolDirection,
} from "../src/engines/chronicles/input/direction.mjs";
import { ChroniclesLemming } from "../src/engines/chronicles/lemming.mjs";
import { ChroniclesCollisionMap } from "../src/engines/chronicles/collision.mjs";
import { ChroniclesToolStack } from "../src/engines/chronicles/tools.mjs";
import { TOOL_DIRECTIONS } from "../src/engines/chronicles/tool-selection.mjs";
import { LemmingCommand, LemmingPose } from "../src/engines/chronicles/lemming-states.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-ui-input.json", import.meta.url)),
);
const direction = (mask) => (mask === 0 || mask === 255 ? null : TOOL_DIRECTIONS[Math.log2(mask)]);

test("actor overlap selection and cycling match original linked-list searches", () => {
    for (const [input, expected] of reference.selection) {
        const [held, current, x, y, cycle] = input;
        const actors = reference.actors.map(([x, y], index) => {
            const actor = new ChroniclesLemming(index + 1, x, y);
            actor.carriedTool = held[index] ? {} : null;
            return actor;
        });
        assert.equal(
            actorAtPointer(actors, { x, y }, actors[current - 1], {
                cycle: Boolean(cycle),
            })?.id ?? 0,
            expected,
            JSON.stringify(input),
        );
    }
});

test("panel hit regions preserve every original horizontal boundary", () => {
    for (const [[x, y], expected] of reference.toolbar) {
        const hit = toolbarAtPointer({ x, y });
        assert.deepEqual(
            hit ? [hit.type === "action" ? [hit.type, hit.action] : [hit.type]] : [],
            expected,
            `${x},${y}`,
        );
    }
});

test("tool direction quantization preserves the original integer thresholds", () => {
    const actor = new ChroniclesLemming(1, 440, 92);
    for (const [[x, y, previous], expected] of reference.direction)
        assert.equal(
            directionAtPointer(actor, { x, y }, { x: 320, y: 20 }, direction(previous)),
            direction(expected),
            `${x},${y},${previous}`,
        );
});

test("initial tool suggestions match original clearance and facing priorities", () => {
    for (const [scenario, expected] of reference.initial) {
        const collisions = new ChroniclesCollisionMap(640, 320);
        for (const [x, y, width, height, fields] of scenario.rectangles)
            for (let row = y / 2; row < (y + height) / 2; row++)
                for (let column = x / 8; column < (x + width) / 8; column++)
                    collisions.cells[row * collisions.width + column] = fields;
        const actor = new ChroniclesLemming(1, 316, 50, {
            direction: scenario.right ? 1 : -1,
            pose: LemmingPose.TOOL_REST,
        });
        actor.motion.originX = 320;
        actor.motion.originY = 64;
        actor.carriedTool = new ChroniclesToolStack(scenario.kind);
        actor.command =
            scenario.kind === 1
                ? LemmingCommand.CHOOSE_CONSTRUCTION
                : LemmingCommand.CHOOSE_DIGGING;
        assert.equal(
            initialToolDirection(actor, collisions),
            direction(expected),
            JSON.stringify(scenario),
        );
    }
});
