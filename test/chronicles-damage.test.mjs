import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesLemming } from "../src/engines/chronicles/lemming.mjs";
import { ChroniclesCreature } from "../src/engines/chronicles/creature.mjs";
import { LemmingState } from "../src/engines/chronicles/lemming-states.mjs";
import {
    removeActorsInBlast,
    dismissCreaturesInBlast,
    hitCreatureWithHadoken,
} from "../src/engines/chronicles/damage.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-damage.json", import.meta.url)),
);
const word = (value) => (value << 16) >> 16;

test("projectile damage matches original geometry, marked deaths and unsigned edge rules", () => {
    for (const [index, scenario] of reference.cases.entries()) {
        const [
            kind,
            px,
            py,
            x,
            y,
            width,
            height,
            pose,
            expectedState,
            expectedRemaining,
            expectedHit,
            expectedSounds,
            expectedBlockers,
        ] = scenario;
        const projectile = { x: px, y: py };
        const sounds = [],
            blockers = [];
        if (kind === "actor-blast") {
            const actor = new ChroniclesLemming(1, x, y, {
                pose,
                state: pose === 21 ? LemmingState.BLOCKING : LemmingState.WALKING,
            });
            actor.motion.remaining = 5;
            removeActorsInBlast(projectile, [actor], {
                setBlockerArea: (bx, by, active) => blockers.push([bx, by, Number(active)]),
            });
            assert.equal(actor.pendingRemoval, expectedRemaining === 255, `actor case ${index}`);
            assert.equal(
                actor.state,
                expectedState === 4
                    ? LemmingState.DYING
                    : expectedState === 3
                      ? LemmingState.BLOCKING
                      : LemmingState.WALKING,
            );
            assert.deepEqual(blockers, expectedBlockers);
            if (actor.pendingRemoval) {
                assert.equal(actor.removed, false, "cleanup waits for the next actor update");
                actor.update({}, null);
                assert.equal(actor.removed, true);
            }
        } else {
            const creature = Object.assign(Object.create(ChroniclesCreature.prototype), {
                pose,
                motion: { x, y, originY: word(y + height - 2), width, height, remaining: 5 },
            });
            if (kind === "creature-blast") dismissCreaturesInBlast(projectile, [creature]);
            else
                assert.equal(
                    Number(hitCreatureWithHadoken(projectile, [creature], (id) => sounds.push(id))),
                    expectedHit,
                    `Hadoken case ${index}`,
                );
            assert.equal(creature.pose, expectedState, `creature case ${index}`);
            assert.equal(creature.motion.remaining, expectedRemaining, `creature case ${index}`);
            assert.deepEqual(sounds, expectedSounds);
        }
    }
});
