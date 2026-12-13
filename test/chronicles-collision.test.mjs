import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
    ChroniclesCollisionMap,
    COLUMN_PROBE_RULES,
    ProbeStatus,
    mergeCollisionFields,
} from "../src/engines/chronicles/collision.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-collision.json", import.meta.url)),
);
const probes = JSON.parse(
    await readFile(new URL("fixtures/chronicles-probes.json", import.meta.url)),
);

test("collision layer updates match 140 original DOS results, including overwrite priority", () => {
    for (const { before, value, onlyEmpty, after } of reference.cases)
        assert.equal(mergeCollisionFields(before, value, onlyEmpty), after);
});

test("resource collision shapes retain their coarse 8x2 geometry and clip at map edges", () => {
    const map = new ChroniclesCollisionMap(32, 8);
    map.stamp({ width: 3, height: 2, cells: Uint16Array.of(0x20, 0x20, 0, 0, 0x40, 0x20) }, -8, 2);
    assert.equal(map.at(0, 2), 0x00200000);
    assert.equal(map.at(7, 3), 0x00200000);
    assert.equal(map.at(8, 2), 0);
    assert.equal(map.at(0, 4), 0x00400000);
    assert.equal(map.at(8, 5), 0x00200000);
    assert.equal(map.at(-1, 2), 0);
});

test("column probes match 1,728 DOS results across all twelve predicates", () => {
    const results = [];
    for (const flag of probes.flags)
        for (let pattern = 0; pattern < probes.patterns; pattern++)
            for (let query = 0; query < probes.queries; query++) {
                const map = new ChroniclesCollisionMap(32, 16);
                for (let row = 0; row < 4; row++)
                    if (pattern & (8 >> row)) map.cells[(row + 1) * map.width + 1] = flag;
                const result = map.probeColumn(8, 2, COLUMN_PROBE_RULES[query]);
                const code =
                    result.status === ProbeStatus.STOPPED
                        ? 255
                        : result.occupancy |
                          (result.status === ProbeStatus.CLEAR
                              ? 32
                              : result.status === ProbeStatus.FULL
                                ? 128
                                : 64);
                results.push(code);
                const example = probes.examples.find(
                    (entry) =>
                        entry.flag === flag && entry.pattern === pattern && entry.query === query,
                );
                if (example) assert.equal(code, example.result);
            }
    assert.equal(results.length, probes.count);
    assert.equal(
        createHash("sha256").update(Uint8Array.from(results)).digest("hex"),
        probes.resultSha256,
    );
});
