import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesCollisionMap } from "../src/engines/chronicles/collision.mjs";
import { ChroniclesLemming } from "../src/engines/chronicles/lemming.mjs";
import { LemmingState } from "../src/engines/chronicles/lemming-states.mjs";
import { advanceHypnotist } from "../src/engines/chronicles/creatures/hypnotist.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-hypnotist.json", import.meta.url)),
);
const states = new Map([
    [1, LemmingState.FALLING],
    [2, LemmingState.WALKING],
    [4, LemmingState.DYING],
    [22, LemmingState.GRABBED],
    [23, LemmingState.HYPNOTIZED],
    [25, LemmingState.HYPNOSIS_DEATH],
]);

test("hypnotist boundary decisions and target mutations match the original", () => {
    const failures = [];
    for (const [index, scenario] of reference.cases.entries()) {
        const collisions = new ChroniclesCollisionMap(640, 320);
        for (const [x, y, width, height, fields] of scenario.rectangles)
            for (let row = y / 2; row < Math.min(collisions.height, (y + height) / 2); row++)
                for (let column = x / 8; column < (x + width) / 8; column++)
                    collisions.cells[row * collisions.width + column] = fields;
        const lemmings = scenario.actors.map(([x, y, facing, pose, state, next, timer], id) => {
            const actor = new ChroniclesLemming(id, x, y, {
                direction: facing ? 1 : -1,
                pose,
                state: states.get(state),
            });
            actor.nextPose = next;
            actor.hypnosisTimer = timer;
            return actor;
        });
        const creature = {
            pose: scenario.pose,
            origin: { x: 160, y: 96 },
            direction: [68, 69].includes(scenario.pose) ? -1 : 1,
            target: lemmings[scenario.target] ?? null,
        };
        const sounds = [],
            contacts = [];
        advanceHypnotist(creature, {
            collisions,
            lemmings,
            playEffect: (id) => sounds.push(id),
            contactSupport: (x, y) => contacts.push([x, y]),
        });
        const result = [
            creature.pose,
            creature.target ? lemmings.indexOf(creature.target) : -1,
            lemmings.map((actor) => [
                [...states].find(([, state]) => state === actor.state)?.[0],
                actor.nextPose,
                actor.hypnosisTimer,
            ]),
        ];
        const expected = [...scenario.result];
        expected[2] = expected[2].slice(0, lemmings.length);
        try {
            assert.deepEqual(result, expected);
            assert.deepEqual(sounds, scenario.sounds);
            assert.deepEqual(contacts, scenario.contacts);
        } catch (error) {
            failures.push({
                index,
                pose: scenario.pose,
                result,
                expected,
                sounds,
                expectedSounds: scenario.sounds,
                contacts,
                expectedContacts: scenario.contacts,
            });
        }
    }
    assert.equal(failures.length, 0, JSON.stringify(failures.slice(0, 5), null, 2));
});
