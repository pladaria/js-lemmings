import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesMotions } from "../src/engines/chronicles/assets/motions.mjs";
import { ChroniclesMotion } from "../src/engines/chronicles/animation.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-motion.json", import.meta.url)),
);
const motions = new ChroniclesMotions(
    await readFile(
        new URL("../assets/the-lemmings-chronicles/graphics/lemdata3.dat", import.meta.url),
    ),
);

test("motion appends match DOS pose reuse, queued clips and overlapping records", () => {
    for (const { offset, repeat, remaining, expected } of reference.cases) {
        const motion = new ChroniclesMotion(72, 96);
        Object.assign(motion, { x: 80, y: 100, pendingX: 2, pendingY: -2, remaining });
        for (let index = 0; index < motion.frames.length; index++)
            motion.frames[index] = { dx: index, dy: index ? -index : 0, sprite: 100 + index };
        motion.append(motions.clip(offset), { reuse: repeat });
        const { frames, ...actual } = motion;
        assert.deepEqual(
            {
                ...actual,
                steps: frames
                    .slice(0, motion.remaining)
                    .map(({ dx, dy, sprite }) => [dx, dy, sprite]),
            },
            expected,
            `clip ${offset}, repeat ${repeat}, queued ${remaining}`,
        );
    }
});

test("motion frames play in reverse and commit displacement at clip boundaries", () => {
    const motion = new ChroniclesMotion(72, 96);
    motion.append(motions.clip(0));
    const snapshots = [];
    while (motion.remaining) {
        const frame = motion.advance();
        snapshots.push([motion.x, motion.y, frame.sprite]);
    }
    assert.deepEqual(snapshots, [
        [70, 82, 5],
        [71, 82, 6],
        [72, 82, 7],
        [73, 82, 8],
    ]);
    assert.equal(motion.originX, 72);
    motion.commit();
    assert.deepEqual([motion.x, motion.y, motion.originX, motion.originY], [81, 82, 80, 96]);
});
