import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { actorBoundaries } from "../src/engines/chronicles/physics/boundaries.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-boundaries.json", import.meta.url)),
);

test("edge clipping and boundary deaths match 1,728 unchanged original DOS calls", () => {
    const digest = createHash("sha256");
    let count = 0;
    for (const x of reference.x)
        for (const y of reference.y)
            for (const size of reference.sizes)
                for (const right of [false, true])
                    for (const state of reference.states) {
                        const { outside, deathCues } = actorBoundaries(
                            {
                                origin: { x, y },
                                direction: right ? 1 : -1,
                                motion: { height: size },
                            },
                            reference.width,
                            reference.height,
                        );
                        const behavior = deathCues ? 4 : state & 127;
                        digest.update(Uint8Array.from([behavior | (outside ? 128 : 0), deathCues]));
                        count++;
                    }
    assert.equal(count, reference.count);
    assert.equal(digest.digest("hex"), reference.resultSha256);
});
