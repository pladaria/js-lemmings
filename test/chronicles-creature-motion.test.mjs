import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesCreatureMotions } from "../src/engines/chronicles/assets/creature-motions.mjs";
import { ChroniclesCreatureMotion } from "../src/engines/chronicles/creature-motion.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-creature-motion.json", import.meta.url)),
);
const bytes = await readFile(
    new URL("../assets/the-lemmings-chronicles/graphics/credata3.dat", import.meta.url),
);
const motions = new ChroniclesCreatureMotions(bytes);
const snapshot = (motion) => [
    motion.x,
    motion.y,
    motion.pendingX,
    motion.pendingY,
    motion.originX,
    motion.originY,
    motion.width,
    motion.height,
    motion.remaining,
    motion.spriteBank,
];

test("all 107 creature poses match original appending, playback and coordinate wrapping", () => {
    assert.equal(createHash("sha256").update(bytes).digest("hex"), reference.motionSha256);
    let frames = 0;
    for (const scenario of reference.cases) {
        const motion = new ChroniclesCreatureMotion(scenario.x, scenario.y);
        motion.pendingX = scenario.pendingX;
        motion.pendingY = scenario.pendingY;
        const clip = motions.pose(scenario.pose);
        assert.equal(clip.offset, scenario.offset);
        motion.append(clip);
        motion.peek();
        assert.deepEqual(snapshot(motion), scenario.initial, `pose ${scenario.pose} initial`);
        for (const [tick, expected] of scenario.frames.entries()) {
            const frame = motion.advance();
            assert.deepEqual(
                [...snapshot(motion), frame.sprite],
                expected,
                `pose ${scenario.pose} frame ${tick}`,
            );
            frames++;
        }
        motion.commit();
        assert.deepEqual(snapshot(motion), scenario.committed, `pose ${scenario.pose} commit`);
    }
    assert.equal(frames, 1764);
});
