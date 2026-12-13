import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { readStyleObjects } from "../src/engines/chronicles/assets/styles.mjs";
import { ChroniclesObject, ObjectKind } from "../src/engines/chronicles/objects.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-objects.json", import.meta.url)),
);
const banks = new Map();
for (const name of Object.keys(reference.sources)) {
    const url = new URL(
        `../assets/the-lemmings-chronicles/styles/${name.slice(0, -4)}`,
        import.meta.url,
    );
    const bytes = await Promise.all(
        ["obj", "frl", "blk"].map((ext) => readFile(new URL(`${url}.${ext}`))),
    );
    assert.equal(createHash("sha256").update(bytes[0]).digest("hex"), reference.sources[name]);
    banks.set(name, readStyleObjects(...bytes));
}
const kinds = {
    [ObjectKind.DESTRUCTIBLE]: 0,
    [ObjectKind.OBJECT]: 1,
    [ObjectKind.PICKUP]: 2,
    [ObjectKind.CREATURE]: 3,
    [ObjectKind.TERRAIN]: 4,
};
const snapshot = (object) => [
    kinds[object.kind],
    object.frame,
    object.delay,
    object.remainingLoops,
    Number(object.active),
];

test("all 779 objects and 18,560 animation ticks match original delays and cycles", () => {
    let frames = 0;
    for (const scenario of reference.cases) {
        const definition = banks.get(scenario.bank).definitions.get(scenario.id);
        const object = new ChroniclesObject(
            1,
            { x: 0, y: 0 },
            definition,
            scenario.bank.startsWith("perm"),
        );
        assert.deepEqual(snapshot(object), scenario.initial, JSON.stringify(scenario));
        const hash = createHash("sha256");
        for (let tick = 0; tick < scenario.ticks; tick++) {
            if (object.triggered && (tick === 5 || tick === 160)) object.activate();
            object.advance({ paused: tick >= 20 && tick < 30, suspended: tick >= 45 && tick < 50 });
            const values = snapshot(object);
            hash.update(Uint8Array.from(values));
            const sample = scenario.samples.find((sample) => sample.tick === tick);
            if (sample)
                assert.deepEqual(values, sample.values, `${scenario.bank}:${scenario.id} ${tick}`);
            frames++;
        }
        assert.equal(hash.digest("hex"), scenario.resultSha256, JSON.stringify(scenario));
    }
    assert.equal(frames, 18560);
});
