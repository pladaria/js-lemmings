import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesResources } from "../src/engines/chronicles/assets/resources.mjs";
import { ChroniclesToolbar } from "../src/engines/chronicles/graphics/toolbar.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-toolbar-raster.json", import.meta.url)),
);
const resources = new ChroniclesResources(
    { assetsURL: new URL("../assets/the-lemmings-chronicles/", import.meta.url) },
    { fetch: async (url) => ({ ok: true, arrayBuffer: () => readFile(url) }) },
);

test("complete panel animation frames preserve the original accumulated delta pixels", async () => {
    try {
        for (const scenario of reference.cases) {
            const toolbar = new ChroniclesToolbar(await resources.loadTribe(scenario.style));
            toolbar.select(scenario.action);
            const world = {
                paused: Boolean(scenario.paused),
                nukeCountdown: 0,
                clock: { elapsed: 0 },
                level: {},
            };
            const digest = createHash("sha256");
            for (let tick = 0; tick < scenario.ticks; tick++) {
                const tool = scenario.tool
                    ? { kind: scenario.tool, quantity: tick < 15 ? 8 : tick < 30 ? 255 : 1 }
                    : null;
                toolbar.step({ paused: world.paused, fastForward: Boolean(scenario.fast), tool });
                const frame = toolbar.render(world);
                digest.update(frame.pixels);
                const sample = scenario.samples.find(([index]) => index === tick);
                if (sample)
                    assert.equal(
                        createHash("sha256").update(frame.pixels).digest("hex"),
                        sample[1],
                        `${scenario.style}/${scenario.action}/${scenario.tool}/` +
                            `${scenario.paused}/${scenario.fast}, tick ${tick}`,
                    );
            }
            assert.equal(digest.digest("hex"), scenario.framesSha256, JSON.stringify(scenario));
        }
    } finally {
        resources.destroy();
    }
});
