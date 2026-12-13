import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesMotions } from "../src/engines/chronicles/assets/motions.mjs";
import { ChroniclesMotionEffects } from "../src/engines/chronicles/motion-effects.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-motion-effects.json", import.meta.url)),
);
const bytes = await readFile(
    new URL("../assets/the-lemmings-chronicles/graphics/lemdata3.dat", import.meta.url),
);
const motions = new ChroniclesMotions(bytes);
const snapshot = (effect, pool, initial = false) => [
    effect.x,
    effect.y,
    effect.width,
    effect.height,
    effect.frames.length,
    Number(effect.behindActors),
    effect.direction,
    effect.removed ? 255 : 0,
    effect.remaining,
    effect.spriteBank,
    pool.active.length,
    initial || effect.remaining === effect.frames.length
        ? 0
        : effect.frames[effect.remaining].sprite,
];

test("construction and released-tool effects match original incremental playback", () => {
    assert.equal(createHash("sha256").update(bytes).digest("hex"), reference.motionSha256);
    for (const scenario of reference.cases) {
        const pool = new ChroniclesMotionEffects(4);
        const effect = pool.add(scenario.x, scenario.y, motions.effectClip(scenario.offset), {
            direction: 1,
            behindActors: Boolean(scenario.behindActors),
        });
        const label = `clip ${scenario.offset}, ${scenario.x}, behind ${scenario.behindActors}`;
        assert.deepEqual(snapshot(effect, pool, true), scenario.initial, label);
        for (const [tick, expected] of scenario.frames.entries()) {
            pool.step();
            assert.deepEqual(snapshot(effect, pool), expected, `${label}, tick ${tick}`);
        }
    }
});

test("secondary pool retains allocation order while reusing released slots", () => {
    const pool = new ChroniclesMotionEffects(2);
    const clip = motions.effectClip(0x2058);
    const first = pool.add(10, 20, clip);
    const second = pool.add(20, 20, clip);
    assert.equal(pool.add(30, 20, clip), null);
    first.remaining = 0;
    pool.step();
    const replacement = pool.add(30, 20, clip);
    assert.equal(replacement.id, first.id);
    assert.deepEqual(pool.active, [second, replacement]);
});
