import { ConstructionSlope } from "../src/engines/chronicles/physics/building.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesCollisionMap } from "../src/engines/chronicles/collision.mjs";
import { ChroniclesLemming } from "../src/engines/chronicles/lemming.mjs";
import { LemmingState } from "../src/engines/chronicles/lemming-states.mjs";
import { ChroniclesMotions } from "../src/engines/chronicles/assets/motions.mjs";
import { advanceWeasel } from "../src/engines/chronicles/creatures/weasel.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-weasel.json", import.meta.url)),
);
const motions = new ChroniclesMotions(
    await readFile(
        new URL("../assets/the-lemmings-chronicles/graphics/lemdata3.dat", import.meta.url),
    ),
);
const states = new Map([
    [1, LemmingState.FALLING],
    [2, LemmingState.WALKING],
    [3, LemmingState.BLOCKING],
    [4, LemmingState.DYING],
    [5, LemmingState.JUMPING],
    [6, LemmingState.CONSTRUCTING],
    [11, LemmingState.CONSTRUCTING],
    [22, LemmingState.GRABBED],
    [24, LemmingState.IN_WATER],
]);

test("weasel patrol, distraction, target changes and capture match original decisions", () => {
    const failures = [];
    for (const [index, scenario] of reference.cases.entries()) {
        const collisions = new ChroniclesCollisionMap(640, 320);
        for (const [x, y, width, height, fields] of scenario.rectangles)
            for (let row = y / 2; row < Math.min(collisions.height, (y + height) / 2); row++)
                for (let column = x / 8; column < (x + width) / 8; column++)
                    collisions.cells[row * collisions.width + column] = fields;
        const lemmings = scenario.actors.map(
            ([x, y, facing, pose, state, next, command, remaining, category, interest], id) => {
                const actor = new ChroniclesLemming(id, x, y, {
                    direction: facing ? 1 : -1,
                    pose,
                    state: states.get(state),
                });
                if (state === 11) actor.constructionSlope = ConstructionSlope.VERTICAL;
                actor.nextPose = next;
                actor.command = command || null;
                actor.motion.remaining = remaining;
                actor.motion.category = category;
                actor.enemyInterest = interest;
                return actor;
            },
        );
        const creature = {
            pose: scenario.pose,
            origin: { x: 160, y: 96 },
            target: lemmings[scenario.target] ?? null,
            victim: lemmings[scenario.victim] ?? null,
            spawnY: scenario.spawnY,
            targetY: scenario.targetY,
            targetDirection: scenario.targetDirection,
        };
        const sounds = [],
            secondary = [];
        advanceWeasel(creature, {
            collisions,
            lemmings,
            motions,
            playEffect: (id) => sounds.push(id),
            addMotionEffect: (x, y, clip, options) =>
                secondary.push([x, y, options.direction, clip.offset]),
        });
        const result = [
            creature.pose,
            creature.targetY,
            creature.targetDirection,
            creature.target ? lemmings.indexOf(creature.target) : -1,
            creature.victim ? lemmings.indexOf(creature.victim) : -1,
            lemmings.map((actor) => [
                actor.state === LemmingState.CONSTRUCTING &&
                actor.constructionSlope === ConstructionSlope.VERTICAL
                    ? 11
                    : [...states].find(([, state]) => state === actor.state)?.[0],
                actor.nextPose,
                actor.command ?? 0,
                actor.motion.remaining,
                actor.enemyInterest,
                actor.motion.originX,
            ]),
        ];
        const expected = [...scenario.result];
        expected[5] = expected[5].slice(0, lemmings.length);
        try {
            assert.deepEqual(result, expected);
            assert.deepEqual(sounds, scenario.sounds);
            assert.deepEqual(secondary, scenario.secondary);
        } catch (error) {
            failures.push({
                index,
                pose: scenario.pose,
                result,
                expected,
                sounds,
                expectedSounds: scenario.sounds,
                secondary,
                expectedSecondary: scenario.secondary,
            });
        }
    }
    assert.equal(failures.length, 0, JSON.stringify(failures.slice(0, 5), null, 2));
});
