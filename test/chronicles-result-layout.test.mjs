import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
    chroniclesResultLines,
    chroniclesTribeCompletionLines,
} from "../src/engines/chronicles/frontend/results.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-result-layout.json", import.meta.url)),
);

test("result text and positions match original count, reason and learner branches", () => {
    for (const [result, expected] of reference.cases)
        assert.deepEqual(chroniclesResultLines(result), expected, JSON.stringify(result));
});

test("tribe completion preserves its messages, centering and survivor target", () => {
    for (const [result, expected] of reference.completion)
        assert.deepEqual(chroniclesTribeCompletionLines(result), expected, JSON.stringify(result));
});

test("result composition uses the original frontend DAC palettes and small font", async () => {
    const { ChroniclesResources } = await import("../src/engines/chronicles/assets/resources.mjs");
    const { createChroniclesResultScreen, createChroniclesTribeCompletionScreen } =
        await import("../src/engines/chronicles/frontend/results.mjs");
    const resources = new ChroniclesResources(
        { assetsURL: new URL("../assets/the-lemmings-chronicles/", import.meta.url) },
        { fetch: async (url) => ({ ok: true, arrayBuffer: () => readFile(url) }) },
    );
    try {
        const common = { font: await resources.loadPictures("font") };
        for (const saved of [0, 1, 49, 50]) {
            const result = { levelId: 30, saved, previousPopulation: 20, reason: 1 };
            const screen = await createChroniclesResultScreen(resources, common, result);
            const picture = await resources.loadPicture(saved ? "success" : "fail");
            const frame = screen.render();
            assert.deepEqual([frame.width, frame.height, frame.paletteBits], [320, 200, 6]);
            assert.deepEqual(frame.palette, picture.palette);
            assert.notDeepEqual(frame.pixels, picture.pixels);
            if (saved) {
                const completion = await createChroniclesTribeCompletionScreen(
                    resources,
                    common,
                    result,
                );
                assert.equal(completion.completedTribe, saved >= 50 ? 1 : 0);
                assert.equal(completion.screen.render().pixels.length, 64000);
            }
        }
    } finally {
        resources.destroy();
    }
});
