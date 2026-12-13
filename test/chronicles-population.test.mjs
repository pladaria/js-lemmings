import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesPopulation } from "../src/engines/chronicles/population.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-population.json", import.meta.url)),
);
const snapshot = (population) => [
    population.active,
    population.rescued,
    population.unreleased,
    population.releaseLimit,
    population.released,
    Number(population.stopped),
    Number(population.empty),
    population.survivors,
];

test("population, unreleased survivors and nuke gates match original updates", () => {
    for (const [index, scenario] of reference.cases.entries()) {
        const population = new ChroniclesPopulation(scenario.population, scenario.capacity);
        assert.deepEqual(snapshot(population), scenario.initial);
        for (const [tick, operation] of scenario.operations.entries()) {
            if (operation === "release" || operation === "placed")
                population.release({ placed: operation === "placed" });
            else if (operation === "remove" || operation === "nuke-remove")
                population.remove({ nuking: operation === "nuke-remove" });
            else if (operation === "rescue") population.rescue();
            else population.setUnreleased(operation === "set0" ? 0 : 20);
            assert.deepEqual(
                snapshot(population),
                scenario.frames[tick],
                `scenario ${index}, tick ${tick}, ${operation}`,
            );
        }
    }
});
