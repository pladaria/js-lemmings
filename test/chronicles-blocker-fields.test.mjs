import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesCollisionMap } from "../src/engines/chronicles/collision.mjs";
import { ChroniclesRegionUpdates } from "../src/engines/chronicles/region-updates.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-blocker-fields.json", import.meta.url)),
);

test("deferred blocker fields match 2,000 original updates, clipping and queue capacity", () => {
    let updates = 0;
    for (const scenario of reference.cases) {
        const map = new ChroniclesCollisionMap(reference.width, reference.height);
        map.cells.fill(scenario.initial);
        const regions = new ChroniclesRegionUpdates(map, { unlimited: scenario.unlimited });
        const digest = createHash("sha256");
        const cells = Buffer.alloc(map.cells.length * 4);
        const count = Buffer.alloc(2);
        for (let tick = 0; tick < scenario.ticks; tick++) {
            for (const [when, x, y, active] of scenario.changes)
                if (when === tick) regions.setBlockerArea(x, y, active);
            regions.step();
            map.cells.forEach((value, i) => cells.writeUInt32LE(value, i * 4));
            count.writeUInt16LE(regions.pending.length);
            digest.update(count);
            digest.update(cells);
            const sample = scenario.samples.find((sample) => sample.tick === tick);
            assert.equal(regions.pending.length, sample.pending, JSON.stringify(scenario));
            assert.equal(
                createHash("sha256").update(cells).digest("hex"),
                sample.cellsSha256,
                `${JSON.stringify(scenario.changes)} tick ${tick}`,
            );
            updates++;
        }
        assert.equal(digest.digest("hex"), scenario.framesSha256);
    }
    assert.equal(updates, 2000);
});
