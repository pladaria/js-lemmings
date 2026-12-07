import definition from "../src/games/lemmings/configuration.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";

import { AccessCodes } from "../src/engines/classic/engine/codes.mjs";
import { FixedClock } from "../src/platform/clock.mjs";
import { ProgressStore } from "../src/engines/classic/progress.mjs";

const codes = new AccessCodes(definition.tables.codeSeed, 120);
const encodeCode = (...args) => codes.encode(...args);
const decodeCode = (...args) => codes.decode(...args);
const progressOptions = {
    gameId: "lemmings",
    levelCount: 120,
    musicCount: 17,
    ...definition.progress,
};

test("access codes round-trip every level and variant, with rescue percentages", () => {
    for (let level = 0; level < 120; level++)
        for (let variant = 0; variant < 16; variant++)
            for (const percent of [0, 1, 50, 100])
                assert.deepEqual(decodeCode(encodeCode(level, percent, variant)), {
                    level,
                    variant,
                });
    assert.equal(decodeCode("AAAAAAAAAA"), null);
    assert.equal(decodeCode("bad"), null);
    const code = encodeCode(31, 80);
    assert.equal(decodeCode(code.slice(0, 9) + (code[9] === "A" ? "B" : "A")), null);
});
test("progress survives storage recreation and corrupt storage falls back", () => {
    const values = new Map(),
        storage = { getItem: (k) => values.get(k), setItem: (k, v) => values.set(k, v) };
    const first = new ProgressStore(progressOptions, storage);
    first.complete(29, 100);
    const second = new ProgressStore(progressOptions, storage);
    assert.equal(second.value.level, 30);
    assert.equal(second.value.best[29], 100);
    assert.equal(second.value.unlocked, 30);
    values.set("js-lemmings.progress.lemmings", "invalid");
    values.set("lemmings.vga.progress.v1", JSON.stringify({ version: 1, level: 29 }));
    assert.equal(new ProgressStore(progressOptions, storage).value.level, 0);
});
test("17 logical updates occur regardless of display refresh rate", () => {
    for (const refresh of [30, 60, 120, 144]) {
        const clock = new FixedClock();
        let count = 0;
        for (let i = 0; i <= refresh; i++) clock.advance((i * 1000) / refresh, () => count++);
        assert.equal(count, 17);
    }
});
test("temporary fast forward runs at 60 updates per second and restores the original rate", () => {
    const clock = new FixedClock();
    let count = 0;
    clock.advance(0, () => count++);
    clock.advance(1000, () => count++);
    assert.equal(count, 17);
    clock.advance(2000, () => count++, 60 / 17);
    assert.equal(count, 77);
    clock.advance(3000, () => count++);
    assert.equal(count, 94);
});

test("the original save migrates to the new key and remains isolated between editions", () => {
    const values = new Map();
    const storage = {
        getItem: (key) => values.get(key),
        setItem: (key, value) => values.set(key, value),
    };
    const legacy = JSON.stringify({
        version: 1,
        level: 29,
        unlocked: 30,
        best: { 28: 100 },
        musicIndex: 5,
        inputMode: "Mouse",
    });
    values.set("lemmings.vga.progress.v1", legacy);
    const original = new ProgressStore(progressOptions, storage);
    assert.equal(original.value.level, 29);
    assert.equal(original.value.best[28], 100);
    assert.equal(JSON.parse(values.get("js-lemmings.progress.lemmings")).musicIndex, 5);
    assert.deepEqual(JSON.parse(values.get("js-lemmings.progress.lemmings")).best, { 28: 100 });
    assert.equal(values.get("lemmings.vga.progress.v1"), legacy);
    const holidayOptions = { gameId: "holiday-1993", levelCount: 32, musicCount: 3 };
    const holiday = new ProgressStore(holidayOptions, storage);
    assert.equal(holiday.value.level, 0);
    assert.deepEqual(holiday.value.best, {});
    holiday.complete(31, 100);
    assert.equal(holiday.value.level, 0);
    assert.equal(holiday.value.unlocked, 31);
    assert.equal(new ProgressStore(holidayOptions, storage).value.best[31], 100);
    assert.equal(new ProgressStore(progressOptions, storage).value.level, 29);
    original.select(30);
    assert.equal(JSON.parse(values.get("js-lemmings.progress.lemmings")).level, 30);
    assert.equal(values.get("lemmings.vga.progress.v1"), legacy);
});

test("the new save takes priority over the old key and all further writes use the new key", () => {
    const values = new Map();
    const storage = {
        getItem: (key) => values.get(key),
        setItem: (key, value) => values.set(key, value),
    };
    const legacy = JSON.stringify({ version: 1, level: 10, musicIndex: 2 });
    values.set("lemmings.vga.progress.v1", legacy);
    values.set(
        "js-lemmings.progress.lemmings",
        JSON.stringify({ version: 1, level: 29, musicIndex: 5 }),
    );
    const restored = new ProgressStore(progressOptions, storage);
    assert.equal(restored.value.level, 29);
    assert.equal(restored.value.musicIndex, 5);
    restored.select(31);
    assert.equal(new ProgressStore(progressOptions, storage).value.level, 31);
    assert.equal(JSON.parse(values.get("js-lemmings.progress.lemmings")).level, 31);
    assert.equal(values.get("lemmings.vga.progress.v1"), legacy);
});
