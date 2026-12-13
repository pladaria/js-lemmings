import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesCollisionMap } from "../src/engines/chronicles/collision.mjs";
import {
    canStartBlocking,
    chooseBlockingMotion,
} from "../src/engines/chronicles/physics/blocking.mjs";
import { LemmingState } from "../src/engines/chronicles/lemming-states.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-blocking.json", import.meta.url)),
);
const assignment = JSON.parse(
    await readFile(new URL("fixtures/chronicles-blocker-assignment.json", import.meta.url)),
);

test("blocker clearance and its facing asymmetry match 294 original calls", () => {
    for (const scenario of assignment.cases) {
        const collisions = new ChroniclesCollisionMap(320, 160);
        if (scenario.cell) {
            const [x, y, fields] = scenario.cell;
            collisions.cells[(y / 2) * collisions.width + x / 8] = fields;
        }
        const state = {
            2: LemmingState.WALKING,
            3: LemmingState.BLOCKING,
            10: LemmingState.TRIGGERED,
        }[scenario.state];
        assert.equal(
            canStartBlocking(
                { origin: { x: 80, y: 64 }, direction: scenario.right ? 1 : -1, state },
                collisions,
            ),
            scenario.accepted,
            JSON.stringify(scenario),
        );
    }
    assert.equal(assignment.cases.length, 294);
});

test("blocker foot support and balance match 12,288 unchanged original DOS calls", () => {
    const digest = createHash("sha256");
    let count = 0;
    for (const left of reference.floors)
        for (const middle of reference.floors)
            for (const right of reference.floors)
                for (const facing of [false, true])
                    for (const phase of [false, true])
                        for (const pose of reference.poses)
                            for (const starting of [false, true]) {
                                const collisions = new ChroniclesCollisionMap(320, 160);
                                [left, middle, right].forEach((floor, i) => {
                                    if (floor === null) return;
                                    for (let row = floor / 2; row < collisions.height; row++)
                                        collisions.cells[row * collisions.width + 9 + i] =
                                            0x00200000;
                                });
                                const result = chooseBlockingMotion(
                                    {
                                        origin: { x: 80, y: 64 },
                                        direction: facing ? 1 : -1,
                                        motion: { pose, phase },
                                        state: LemmingState.BLOCKING,
                                    },
                                    collisions,
                                    { starting },
                                );
                                assert.deepEqual(result.supportContacts, []);
                                digest.update(
                                    Uint8Array.from([
                                        result.state === LemmingState.BLOCKING ? 3 : 2,
                                        result.pose,
                                        Number(result.phase),
                                        result.depth,
                                    ]),
                                );
                                count++;
                            }
    assert.equal(count, reference.count);
    assert.equal(digest.digest("hex"), reference.resultSha256);
});
