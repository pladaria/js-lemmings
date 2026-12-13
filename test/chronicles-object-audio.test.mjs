import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesObjectCues } from "../src/engines/chronicles/audio/object-cues.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-object-audio.json", import.meta.url)),
);
const banks = await Promise.all(
    [1, 2, 3].map(
        async (style) =>
            new ChroniclesObjectCues(
                await readFile(
                    new URL(
                        `../assets/the-lemmings-chronicles/styles/perm00${style}.sfx`,
                        import.meta.url,
                    ),
                ),
            ),
    ),
);

test("680 object-animation sound lookups match the original style tables", () => {
    for (const { style, set, frame, sound } of reference.cases)
        assert.equal(banks[style - 1].cue(set, frame), sound, `${style}:${set}:${frame}`);
    for (const bank of banks) assert.equal(bank.cue(0, 0), null);
});
