import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import tables from "../src/games/lemmings-2/tables.generated.mjs";
import { TribesFanPump } from "../src/engines/tribes/physics/fan-pump.mjs";

const cases = JSON.parse(
    await readFile(new URL("./fixtures/tribes-fan-pump.json", import.meta.url)),
);

test("the fan pump matches DOS while winding, unwinding, resuming and selecting another command", () => {
    for (const [index, entry] of cases.entries()) {
        const pump = new TribesFanPump(tables);
        for (const [tick, [active, held]] of entry.inputs.entries()) {
            pump.update(active, held);
            const { phase, unwinding, strength } = pump;
            assert.deepEqual(
                { phase, unwinding, strength },
                entry.expected[tick],
                `sequence ${index}, sample ${tick}`,
            );
        }
    }
});
