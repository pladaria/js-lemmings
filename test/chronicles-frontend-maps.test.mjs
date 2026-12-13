import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesCampaign } from "../src/engines/chronicles/campaign.mjs";
import layout from "../src/games/the-lemmings-chronicles/frontend-data.mjs";
import {
    chroniclesMapCounters,
    ChroniclesMapScreen,
    ChroniclesTribeScreen,
} from "../src/engines/chronicles/frontend/maps.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-map-counters.json", import.meta.url)),
);

test("tribe map counters retain all original positions and single-digit color quirks", () => {
    for (const { tribe, level, saved, draws } of reference.cases)
        assert.deepEqual(chroniclesMapCounters(tribe, level, saved), draws);
});

test("island order and tribe level selection retain independent progress and gaps", () => {
    const map = new ChroniclesMapScreen(null, null, layout);
    map.move({ x: 30, y: 120 });
    map.press();
    assert.deepEqual(map.request, { type: "tribe", tribe: 3 });
    map.key({ code: "Digit3" });
    assert.deepEqual(map.request, { type: "tribe", tribe: 1 });
    const campaign = new ChroniclesCampaign();
    campaign.recordResult(2, 1, 18);
    campaign.recordResult(2, 3, 22);
    const screen = new ChroniclesTribeScreen(null, null, layout, campaign, 2);
    assert.equal(screen.unlocked, 2);
    for (let level = 1; level <= 30; level++) {
        const poly = layout.tribes[2].regions[level + 1];
        screen.move({ x: (poly[0] + poly[4]) / 2, y: (poly[1] + poly[5]) / 2 });
        screen.request = null;
        screen.press();
        assert.deepEqual(screen.request, level <= 2 ? { type: "level", tribe: 2, level } : null);
    }
});
