import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
    ChroniclesLevelEnding,
    LevelEndPhase,
    fadeColor,
    ChroniclesPaletteFade,
} from "../src/engines/chronicles/ending.mjs";
const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-ending.json", import.meta.url)),
);
const phases = new Map([
    [0, LevelEndPhase.PLAYING],
    [99, LevelEndPhase.WAITING],
    [100, LevelEndPhase.FADING],
]);

test("original level-end eligibility preserves pending transitions, nuke and timeout rules", () => {
    for (const [input, expected] of reference.cases) {
        const [
            enabled,
            inhibited,
            empty,
            stopped,
            nukeCountdown,
            expired,
            learner,
            reason,
            phase,
            delay,
            stopMusic,
        ] = input;
        const ending = new ChroniclesLevelEnding();
        Object.assign(ending, { reason, phase: phases.get(phase), delay, stopMusic: !!stopMusic });
        const result = ending.check({
            enabled,
            inhibited,
            population: { empty, stopped },
            nukeCountdown,
            expired,
            learner,
        });
        assert.deepEqual(
            [
                Number(result !== null),
                [...phases].find(([, v]) => v === ending.phase)[0],
                ending.reason,
                result?.nukeCountdown ?? nukeCountdown,
                ending.delay,
                Number(ending.stopMusic),
            ],
            expected,
            JSON.stringify(input),
        );
    }
});

test("palette channel decisions match original tie order and remain black on completion", () => {
    for (const [input, expected] of reference.fadeColors) {
        const color = Uint8Array.from(input);
        const changed = fadeColor(color, 0);
        assert.deepEqual([...color, Number(!changed)], expected, JSON.stringify(input));
    }
    const palette = new Uint8Array(768);
    palette.set([0xff, 0x80, 0x41]);
    const fade = new ChroniclesPaletteFade(palette);
    assert.deepEqual([...fade.colors.slice(0, 3)], [63, 0, 1]);
    for (let i = 0; i < 10; i++) assert.equal(fade.step(), false);
    assert.equal(fade.step(), false);
    assert.equal(fade.colors.some(Boolean), false);
    assert.equal(fade.step(), true);
});
