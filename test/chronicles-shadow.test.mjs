import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesCollisionMap } from "../src/engines/chronicles/collision.mjs";
import { ChroniclesLemming } from "../src/engines/chronicles/lemming.mjs";
import { LemmingState } from "../src/engines/chronicles/lemming-states.mjs";
import { advanceShadow } from "../src/engines/chronicles/creatures/shadow.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-shadow.json", import.meta.url)),
);

test("shadow target selection, turning, steps, capture and water match the original", () => {
    const failures = [];
    for (const [index, scenario] of reference.cases.entries()) {
        const collisions = new ChroniclesCollisionMap(640, 320);
        for (const [x, y, width, height, fields] of scenario.rectangles)
            for (let row = y / 2; row < Math.min(collisions.height, (y + height) / 2); row++)
                for (let column = x / 8; column < (x + width) / 8; column++)
                    collisions.cells[row * collisions.width + column] = fields;
        const lemmings = scenario.actors.map(
            ([x, y, facing, pose, state], id) =>
                new ChroniclesLemming(id, x, y, {
                    direction: facing ? 1 : -1,
                    pose,
                    state: state === 3 ? LemmingState.BLOCKING : LemmingState.WALKING,
                }),
        );
        const creature = {
            pose: scenario.pose,
            origin: { x: 160, y: 96 },
            direction: scenario.facing ? 1 : -1,
            target: null,
        };
        const sounds = [],
            contacts = [],
            blockers = [];
        advanceShadow(creature, {
            collisions,
            lemmings,
            playEffect: (id) => sounds.push(id),
            contactSupport: (x, y) => contacts.push([x, y]),
            regionUpdates: {
                setBlockerArea: (x, y, active) => blockers.push([x, y, Number(active)]),
            },
        });
        const result = [
            creature.pose,
            Number(creature.direction > 0),
            creature.target ? lemmings.indexOf(creature.target) : -1,
            lemmings.map((actor) => [
                actor.motion.pendingX,
                actor.motion.pendingY,
                actor.motion.originX,
                actor.motion.originY,
                (actor.direction > 0 ? 1 : 0) | (actor.motion.phase ? 2 : 0),
                actor.state === LemmingState.BLOCKING ? 3 : 2,
                actor.nextPose,
                actor.motion.remaining,
            ]),
        ];
        try {
            assert.deepEqual(result, scenario.result);
            assert.deepEqual(sounds, scenario.sounds);
            assert.deepEqual(contacts, scenario.contacts);
            assert.deepEqual(blockers, scenario.blockers);
        } catch (error) {
            failures.push({
                index,
                pose: scenario.pose,
                result,
                expected: scenario.result,
                sounds,
                expectedSounds: scenario.sounds,
                contacts,
                expectedContacts: scenario.contacts,
                blockers,
                expectedBlockers: scenario.blockers,
            });
        }
    }
    assert.equal(failures.length, 0, JSON.stringify(failures.slice(0, 5), null, 2));
});
