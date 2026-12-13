import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesCollisionMap } from "../src/engines/chronicles/collision.mjs";
import { advanceBurrower } from "../src/engines/chronicles/creatures/burrower.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-burrower.json", import.meta.url)),
);

test("burrower gait, excavation priorities, grace steps and steel match original decisions", () => {
    const failures = [];
    for (const [index, scenario] of reference.cases.entries()) {
        const collisions = new ChroniclesCollisionMap(640, 320);
        for (const [x, y, width, height, fields] of scenario.rectangles)
            for (let row = y / 2; row < Math.min(collisions.height, (y + height) / 2); row++)
                for (let column = x / 8; column < (x + width) / 8; column++)
                    collisions.cells[row * collisions.width + column] = fields;
        const creature = {
            pose: scenario.pose,
            origin: { x: 160, y: 96 },
            burrowRemaining: scenario.remaining,
        };
        const sounds = [],
            contacts = [],
            erases = [];
        advanceBurrower(creature, {
            collisions,
            playEffect: (id) => sounds.push(id),
            contactSupport: (x, y) => contacts.push([x, y]),
            regionUpdates: { removeTerrainColumn: (x, y, count) => erases.push([x, y, count]) },
        });
        const result = [creature.pose, creature.burrowRemaining];
        try {
            assert.deepEqual(result, scenario.result);
            assert.deepEqual(sounds, scenario.sounds);
            assert.deepEqual(contacts, scenario.contacts);
            assert.deepEqual(erases, scenario.erases);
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
                erases,
                expectedErases: scenario.erases,
            });
        }
    }
    assert.equal(failures.length, 0, JSON.stringify(failures.slice(0, 5), null, 2));
});
