import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesCollisionMap } from "../src/engines/chronicles/collision.mjs";
import {
    probeCreatureColumn,
    probeCreatureRow,
    creatureSupportDepth,
    creatureCellMatches,
} from "../src/engines/chronicles/physics/creature-probes.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-creature-probes.json", import.meta.url)),
);

test("creature probes match defined original results across 5,040 scenarios", () => {
    const maps = new Map();
    for (const terrain of ["empty", "floor", "wall", "water"]) {
        const map = new ChroniclesCollisionMap(320, 160);
        for (let row = 0; row < map.height; row++)
            for (let column = 0; column < map.width; column++)
                map.cells[row * map.width + column] =
                    terrain === "floor" && row >= 40
                        ? 0x00600000
                        : terrain === "wall" && column === 20
                          ? 0x00200000
                          : terrain === "water" && row >= 32 && row < 40
                            ? 0x08000000
                            : 0;
        maps.set(terrain, map);
    }
    let comparisons = 0;
    for (const scenario of reference.cases) {
        const [terrain, x, y, offset, count, mask, ...expected] = scenario;
        const creature = { origin: { x, y } };
        const map = maps.get(terrain);
        const column = probeCreatureColumn(creature, map, offset, offset, count, mask);
        const row = probeCreatureRow(creature, map, offset, offset, count, mask);
        const actual = [
            column.clear,
            column.outside,
            row.clear,
            row.outside,
            creatureSupportDepth(creature, map, offset, offset, count, 0, mask),
            creatureCellMatches(creature, map, offset, offset, mask),
        ];
        expected.forEach((value, i) => {
            // Undefined DOS stack locals and out-of-map memory contents are outside this fixture.
            if (value === null) return;
            assert.equal(actual[i], value, `field ${i}: ${JSON.stringify(scenario)}`);
            comparisons++;
        });
    }
    assert.equal(reference.cases.length, 5040);
    assert.equal(comparisons, 26268);
});
