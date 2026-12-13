import assert from "node:assert/strict";
import test from "node:test";
import { ChroniclesProgress } from "../src/engines/chronicles/progress.mjs";

function memoryStorage() {
    const values = new Map();
    return {
        values,
        getItem: (key) => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, value),
    };
}

test("Chronicles keeps eight named campaign snapshots and restores the active run", () => {
    const storage = memoryStorage();
    const progress = new ChroniclesProgress({ storage });
    assert.equal(progress.slots.length, 8);
    assert.equal(progress.loadSlot(0), false);
    assert.equal(progress.canPlay(1, 1), true);
    assert.equal(progress.canPlay(1, 2), false);
    progress.recordResult(1, 1, 16, 2);
    progress.saveSlot(0, "first game");
    progress.recordResult(1, 3, 25);
    progress.recordResult(2, 1, 19);
    progress.saveSlot(7, "another game");
    const restored = new ChroniclesProgress({ storage });
    assert.equal(restored.activeSlot, 7);
    assert.equal(restored.campaign.completedLevels, 3);
    assert.equal(restored.entryPopulation(1, 2), 18);
    assert.equal(restored.canPlay(1, 2), true);
    assert.equal(restored.canPlay(1, 3), false);
    assert.equal(restored.loadSlot(0), true);
    assert.equal(restored.campaign.completedLevels, 1);
    restored.recordResult(1, 1, 20);
    assert.equal(restored.slots[0].campaign.tribes[0].levels[0], 18);
    assert.deepEqual(restored.slotSummary(7), {
        name: "another game",
        levels: [2, 2, 1],
        completed: 3,
    });
    restored.resetCampaign();
    assert.equal(restored.campaign.completedLevels, 0);
    assert.equal(restored.activeSlot, null);
    assert.equal(restored.loadSlot(7), true);
    assert.equal(storage.values.size, 1);
    assert.equal(storage.values.has("js-lemmings.progress.the-lemmings-chronicles"), true);
});

test("Adults and Kids keep learner and replay result eligibility independent", () => {
    const progress = new ChroniclesProgress({ storage: memoryStorage() });
    assert.equal(progress.recordResult(1, 1, 10, 0, { adults: true, learner: true }), false);
    assert.equal(progress.recordResult(1, 1, 10, 0, { adults: true, replay: true }), false);
    assert.equal(progress.recordResult(1, 1, 10, 0, { learner: true, replay: true }), true);
    assert.equal(progress.recordResult(1, 2, 10, 0, { adults: true }), true);
    assert.equal(progress.campaign.completedLevels, 2);
});

test("invalid saves and storage failures do not replace valid campaigns or interrupt play", () => {
    const storage = memoryStorage();
    const progress = new ChroniclesProgress({ storage });
    progress.saveSlot(0, "");
    progress.saveSlot(1, "01234567890123456");
    assert.throws(() => progress.saveSlot(2, "012345678901234567"), /17/);
    assert.throws(() => progress.saveSlot(2, "bad\nname"), /ASCII/);
    assert.throws(() => progress.loadSlot(8), /slot/);
    const key = "js-lemmings.progress.the-lemmings-chronicles";
    const saved = JSON.parse(storage.getItem(key));
    saved.slots[1].campaign.tribes[0].levels[1] = -1;
    saved.slots[2] = { name: "broken", campaign: {} };
    saved.activeSlot = 2;
    storage.setItem(key, JSON.stringify(saved));
    const restored = new ChroniclesProgress({ storage });
    assert.equal(restored.slots[0].name, "");
    assert.equal(restored.slots[1], null);
    assert.equal(restored.slots[2], null);
    assert.equal(restored.activeSlot, null);
    const denied = new ChroniclesProgress({
        storage: {
            getItem() {
                throw new Error("denied");
            },
            setItem() {
                throw new Error("denied");
            },
        },
    });
    assert.equal(denied.recordResult(1, 1, 20), true);
    denied.saveSlot(0, "still playable");
    assert.equal(denied.loadSlot(0), true);
});

test("result eligibility matches all 48 original Adults, learner and replay branches", async () => {
    const { readFile } = await import("node:fs/promises");
    const reference = JSON.parse(
        await readFile(new URL("fixtures/chronicles-result-eligibility.json", import.meta.url)),
    );
    for (const { tribe, level, adults, learner, replay, saved } of reference.cases) {
        const progress = new ChroniclesProgress({ storage: memoryStorage() });
        progress.recordResult(tribe, level, 5, 0, { adults, learner, replay });
        assert.equal(
            progress.campaign.level(tribe, level),
            saved,
            JSON.stringify({ tribe, level, adults, learner, replay }),
        );
    }
});
