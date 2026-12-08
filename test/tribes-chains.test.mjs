import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import tables from "../src/games/lemmings-2/tables.generated.mjs";
import { TribesChains } from "../src/engines/tribes/physics/chains.mjs";

const cases = JSON.parse(await readFile(new URL("./fixtures/tribes-chains.json", import.meta.url)));

for (const entry of cases)
    test(`DOS chains: ${entry.length} links, fan ${entry.fan.strength}`, () => {
        const parts = Array.from({ length: entry.length + 4 }, () => ({
            x: 240,
            y: 72,
            graphic: 0,
            frame: 0,
        }));
        const simulation = { tables, fan: entry.fan, world: { objects: [{ type: 0, parts }] } };
        const chains = new TribesChains(simulation);
        for (const [tick, expected] of entry.expected.entries()) {
            chains.update();
            const chain = chains.chains[0];
            const actual = {
                phase: chain.phase,
                targetAmplitude: chain.targetAmplitude,
                adjustmentTicks: chain.adjustmentTicks,
                rootAmplitude: chain.root.amplitude,
                rootShift: chain.root.shift,
                nodes: chain.nodes.map(({ occupant, ...values }) => values),
            };
            assert.deepEqual(actual, expected, `update ${tick + 1}`);
        }
    });
