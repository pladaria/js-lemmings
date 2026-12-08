import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import tables from "../src/games/lemmings-2/tables.generated.mjs";
import { TribesLemming } from "../src/engines/tribes/lemming.mjs";
import { advanceWindMotion } from "../src/engines/tribes/physics/wind.mjs";

const cases = JSON.parse(await readFile(new URL("./fixtures/tribes-wind.json", import.meta.url)));

test("fan forces match all eight original fixed-point responses", () => {
    for (const entry of cases) {
        const lemming = new TribesLemming(0, 200, 160, entry.start.direction ?? 1);
        Object.assign(lemming.flight, entry.start);
        const target = advanceWindMotion(lemming, entry.fan, tables, entry.kind, entry.lift);
        const { vx, vy, angle, liftTicks } = lemming.flight;
        assert.deepEqual(
            { ...target, vx, vy, angle, liftTicks, direction: lemming.direction },
            entry.expected,
            `${entry.kind}: ${JSON.stringify(entry.fan)}, ${JSON.stringify(entry.start)}`,
        );
    }
});
