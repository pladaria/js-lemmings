import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import definition from "../src/games/lemmings-2/configuration.mjs";
import cinematics from "../src/games/lemmings-2/cinematics.generated.mjs";
import { TribesResources } from "../src/engines/tribes/assets/resources.mjs";
import { TribesTextGraphics } from "../src/engines/tribes/graphics/text.mjs";
import { IndexedSurface } from "../src/engines/tribes/graphics/indexed-surface.mjs";
import { TribesIntroScene } from "../src/engines/tribes/frontend/cinematic.mjs";

const cases = JSON.parse(
    await readFile(new URL("./fixtures/tribes-intro-text.json", import.meta.url)),
);
const resources = new TribesResources(definition, {
    fetch: async (url) => ({
        ok: true,
        arrayBuffer: async () => new Uint8Array(await readFile(url)).buffer,
    }),
});
const art = await resources.loadInterface();
const text = new TribesTextGraphics(art, definition.tables);

test("all 46 intro text blocks match original DOS line origins, spacing and wrapping", () => {
    assert.equal(cases.length, 46);
    for (const { chapter, input, expected } of cases) {
        const actual = [];
        const recorder = new TribesTextGraphics(art, definition.tables);
        recorder.draw = (_surface, text, x, y) => actual.push({ text, x, y });
        recorder.drawBox(
            null,
            input.text,
            input.x + input.originX,
            input.y + input.originY,
            input.width,
            { align: input.align },
        );
        assert.deepEqual(actual, expected, `${chapter}: ${input.text}`);
    }
});

test("color and monochrome intro text composition retains original spaces and bottom rows", async () => {
    for (const [mode, recordings] of Object.entries(cinematics)) {
        const intro = await TribesIntroScene.load(
            resources,
            text,
            { playIntroEffect() {} },
            {
                mono: mode === "monochrome",
            },
        );
        const chapters = Object.keys(recordings);
        for (const { chapter, poseIndex, input, expected } of cases) {
            intro.chapter = chapters.indexOf(chapter);
            const pose = recordings[chapter].poses[poseIndex];
            assert.deepEqual(pose.slice(0, 9), [
                "text",
                pose[1],
                input.originX,
                input.originY,
                input.x,
                input.y,
                input.width,
                input.align,
                pose[8],
            ]);
            assert.equal(intro.art[intro.chapter].texts[pose[1]], input.text);
            const actual = new IndexedSurface();
            const originalLayout = new IndexedSurface();
            intro.drawPose(actual, pose);
            for (const line of expected)
                text.draw(originalLayout, line.text, line.x, line.y, { colorOffset: pose[8] });
            assert.deepEqual(actual.pixels, originalLayout.pixels, `${mode}/${chapter}`);
        }
    }
});
