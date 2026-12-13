import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesCollisionMap } from "../src/engines/chronicles/collision.mjs";
import { chooseFallingMotion } from "../src/engines/chronicles/physics/falling.mjs";
import {
    FallingMotion,
    LemmingPose,
    LemmingState,
} from "../src/engines/chronicles/lemming-states.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-falling.json", import.meta.url)),
);
const motionIds = {
    [FallingMotion.DROP]: 15,
    [FallingMotion.LAST_DROP]: 17,
    [FallingMotion.LAND]: 18,
    [FallingMotion.WATER_ENTRY]: 34,
    [FallingMotion.JUMP_WATER_ENTRY]: 143,
    [FallingMotion.OPEN_UMBRELLA]: 109,
};

test("falling contact, water entry and umbrella clearance match the original DOS decisions", () => {
    for (const { input, expected } of reference.cases) {
        const collisions = new ChroniclesCollisionMap(320, 160);
        if (input.floor !== null)
            for (let y = input.floor / 2; y < collisions.height; y++)
                for (let x = 0; x < collisions.width; x++)
                    collisions.cells[y * collisions.width + x] = 0x00200000;
        for (let row = 0; row < 4; row++)
            if (input.water & (8 >> row))
                for (let x = 0; x < collisions.width; x++)
                    collisions.cells[(14 + row) * collisions.width + x] = 0x08000000;
        const lemming = {
            origin: { x: 80, y: 32 },
            state: LemmingState.FALLING,
            motion: {
                category: input.category,
                pose: input.jump ? LemmingPose.JUMP_FALL : LemmingPose.FALL,
            },
            fall: { active: true, counter: input.counter, probeDepth: 7 },
            abilities: { umbrella: input.umbrella },
        };
        const { motion, state, ...result } = chooseFallingMotion(lemming, collisions);
        assert.deepEqual(
            {
                ...result,
                pose: motionIds[motion],
                state: state === LemmingState.IN_WATER ? 24 : 1,
            },
            expected,
            JSON.stringify(input),
        );
    }
});
