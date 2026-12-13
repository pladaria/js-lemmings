import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesClock } from "../src/engines/chronicles/clock.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-clock.json", import.meta.url)),
);

test("level clock, pause, warning cues and timeout policy match 38,800 original updates", () => {
    let updates = 0;
    for (const scenario of reference.cases) {
        const clock = new ChroniclesClock(scenario.remaining);
        const digest = createHash("sha256");
        for (let tick = 0; tick < scenario.ticks; tick++) {
            const event = clock.step({
                paused: tick >= 10 && tick < 30,
                learner: scenario.learner,
                allowTimeout: scenario.allowTimeout,
            });
            const values = [
                clock.elapsed,
                clock.updatesRemaining,
                Number(clock.expired),
                Number(event.stopMusic),
                event.sound === null ? 0 : event.sound + 1,
            ];
            const bytes = Buffer.alloc(values.length * 2);
            values.forEach((value, i) => bytes.writeUInt16LE(value, i * 2));
            digest.update(bytes);
            const sample = scenario.samples.find((sample) => sample.tick === tick);
            if (sample) assert.deepEqual(values, sample.values, `${scenario.remaining}: ${tick}`);
            updates++;
        }
        assert.equal(digest.digest("hex"), scenario.framesSha256, JSON.stringify(scenario));
    }
    assert.equal(updates, 38800);
});

test("clock pickups preserve the original zero clamp and fractional second", () => {
    for (const { elapsed, expected } of reference.rewinds) {
        const clock = new ChroniclesClock(420 - elapsed);
        clock.updatesRemaining = 13;
        clock.rewindMinute();
        assert.deepEqual([clock.elapsed, clock.updatesRemaining, Number(clock.expired)], expected);
    }
});
