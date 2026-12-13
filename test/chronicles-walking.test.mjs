import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesCollisionMap } from "../src/engines/chronicles/collision.mjs";
import { chooseWalkingMotion } from "../src/engines/chronicles/physics/walking.mjs";
import {
    FallingMotion,
    LemmingState,
    WalkingMotion,
} from "../src/engines/chronicles/lemming-states.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-walking.json", import.meta.url)),
);
const motionIds = {
    [WalkingMotion.CONTINUE]: 0,
    [WalkingMotion.WALK]: 2,
    [WalkingMotion.STEP_UP]: 8,
    [WalkingMotion.STEP_DOWN]: 10,
    [WalkingMotion.TURN]: 11,
    [WalkingMotion.BEGIN_FALL]: 12,
    [FallingMotion.DROP]: 15,
    [WalkingMotion.RELEASE_BLOCK]: 23,
};

function* scenarios() {
    for (const right of reference.right)
        for (const category of reference.categories)
            for (const pose of reference.poses)
                for (const rectangles of reference.geometries[Number(right)])
                    yield { right, category, pose, rectangles };
    // Fixture geometry uses a portable LCG, independently of the game's random generator.
    let seed = reference.random.seed;
    const pick = (items) => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return items[seed % items.length];
    };
    for (let index = 0; index < reference.random.count; index++) {
        const rectangles = [];
        for (let y = 40; y < 84; y += 2)
            for (let x = 64; x < 104; x += 8) {
                const fields = pick(reference.random.flags);
                if (fields) rectangles.push([x, y, 8, 2, fields]);
            }
        yield {
            rectangles,
            right: pick(reference.right),
            category: pick(reference.categories),
            pose: pick(reference.poses),
        };
    }
}

test("walking, steps, turns and loss of support match 2,760 original DOS decisions", () => {
    const results = [];
    let index = 0;
    for (const input of scenarios()) {
        const collisions = new ChroniclesCollisionMap(320, 160);
        for (const [left, top, width, height, fields] of input.rectangles)
            for (let y = top / 2; y < (top + height) / 2; y++)
                for (let x = left / 8; x < (left + width) / 8; x++)
                    collisions.cells[y * collisions.width + x] = fields;
        const { motion, state, falling, depth } = chooseWalkingMotion(
            {
                origin: { x: 80, y: 64 },
                direction: input.right ? 1 : -1,
                state: LemmingState.WALKING,
                motion: { category: input.category, pose: input.pose },
                fall: { active: false, probeDepth: 7 },
            },
            collisions,
        );
        const result = {
            pose: motionIds[motion],
            state: state === LemmingState.FALLING ? 1 : 2,
            falling,
            depth,
        };
        const example = reference.examples.find((example) => example.index === index);
        if (example) {
            const { index: ignored, ...expected } = example;
            assert.deepEqual(result, expected, JSON.stringify(input));
        }
        results.push(result.pose, result.state, Number(falling), depth);
        index++;
    }
    assert.equal(index, reference.count);
    assert.equal(
        createHash("sha256").update(Uint8Array.from(results)).digest("hex"),
        reference.resultSha256,
    );
});
