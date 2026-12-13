import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { pointInRegion } from "../src/engines/chronicles/frontend/hit-regions.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-hit-regions.json", import.meta.url)),
);

test("16,908 frontend point classifications retain the original integer edge behavior", () => {
    let count = 0;
    for (const [polygon, cases] of reference.regions)
        for (const [x, y, expected] of cases) {
            assert.equal(
                pointInRegion({ x, y }, polygon),
                expected,
                JSON.stringify({ polygon, x, y }),
            );
            count++;
        }
    assert.equal(count, 16908);
    assert.equal(pointInRegion(null, [1, 1, 10, 1, 10, 10, 1, 10]), false);
});
