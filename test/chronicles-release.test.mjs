import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesMotions } from "../src/engines/chronicles/assets/motions.mjs";
import { ChroniclesRelease, createReleasedLemming } from "../src/engines/chronicles/release.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-release.json", import.meta.url)),
);
const motions = new ChroniclesMotions(
    await readFile(
        new URL("../assets/the-lemmings-chronicles/graphics/lemdata3.dat", import.meta.url),
    ),
);
const initialActor = (actor) => {
    const m = actor.motion;
    return [
        m.x,
        m.y,
        m.pendingX,
        m.pendingY,
        m.originX,
        m.originY,
        0,
        m.height,
        (actor.direction > 0 ? 1 : 0) | 2 | (actor.fall.active ? 8 : 0),
        actor.lastStepDepth,
        actor.fall.probeDepth,
        actor.fall.counter,
        m.pose,
        m.category,
        2,
        actor.nextPose,
        0,
        m.remaining,
        actor.frame.sprite,
    ];
};

test("release rotation, delays, pause gates and newborn actors match the original", () => {
    for (const scenario of reference.cases) {
        const scheduler = new ChroniclesRelease(
            { releaseRate: scenario.rate, releaseDelay: scenario.delay },
            scenario.entries.map(([x, y, mode]) => ({
                x,
                y,
                direction: mode & 1 ? -1 : 1,
                alternating: mode === 2,
            })),
        );
        const births = [],
            frames = [];
        let count = 0;
        for (let tick = 0; tick < 48; tick++) {
            scheduler.step(
                (x, y, direction) => {
                    if (count === scenario.maximum) return null;
                    const actor = createReleasedLemming(++count, x, y, direction, motions);
                    births.push([tick, initialActor(actor)]);
                    return actor;
                },
                {
                    stopped: scenario.gate > 0 && scenario.gate < 5 && tick >= 10 && tick < 18,
                },
            );
            frames.push([
                scheduler.remaining,
                scheduler.entranceIndex,
                count,
                ...scheduler.entrances.map(
                    (entry) => (entry.direction > 0 ? 0 : 1) | (entry.alternating ? 2 : 0),
                ),
            ]);
        }
        const label = JSON.stringify({ ...scenario, births: undefined });
        assert.deepEqual(births, scenario.births, label);
        assert.equal(
            createHash("sha256").update(JSON.stringify(frames)).digest("hex"),
            scenario.framesSha256,
            label,
        );
    }
});
