import assert from "node:assert/strict";
import { test } from "node:test";
import { TribesPreferences, TribesProgress } from "../src/engines/tribes/progress.mjs";

function memoryStorage() {
    const values = new Map();
    return {
        values,
        getItem: (key) => values.get(key),
        setItem: (key, value) => values.set(key, value),
    };
}

test("Tribes unlocks each tribe independently and carries survivors into its next level", () => {
    const progress = new TribesProgress({ storage: memoryStorage() });
    assert.equal(progress.entryPopulation(0, 0), 60);
    assert.equal(progress.entryPopulation(0, 1), 0);
    assert.equal(progress.unlockedLevels(0), 1);
    assert.equal(progress.recordResult(0, 0, 55, 2), true);
    assert.equal(progress.entryPopulation(0, 1), 55);
    assert.equal(progress.unlockedLevels(0), 2);
    assert.equal(progress.unlockedLevels(1), 1);
    assert.equal(progress.recordResult(0, 0, 55, 3), false);
    assert.equal(progress.campaign.records[0].medal, 2);
    for (let level = 1; level < 10; level++) progress.recordResult(0, level, 55, 3);
    assert.equal(progress.unlockedLevels(0), 10);
    assert.equal(progress.tribeMedal(0), 2);
    assert.equal(progress.tribeMedal(1), 0);
});

test("eight named slots remain independent across localStorage recreation", () => {
    const storage = memoryStorage();
    storage.setItem("js-lemmings.progress.lemmings", "unchanged");
    const first = new TribesProgress({ storage });
    first.recordResult(3, 0, 60, 3);
    first.select(3, 1);
    first.saveSlot(7, "First campaign");
    first.recordResult(3, 1, 58, 2);
    const second = new TribesProgress({ storage });
    assert.equal(second.campaign.records[31].saved, 58);
    assert.equal(second.loadSlot(7), true);
    assert.equal(second.campaign.records[31].saved, 0);
    assert.equal(second.campaign.records[30].saved, 60);
    assert.equal(second.campaign.tribe, 3);
    assert.equal(second.campaign.level, 1);
    assert.equal(second.loadSlot(0), false);
    assert.equal(storage.getItem("js-lemmings.progress.lemmings"), "unchanged");
    assert.throws(() => second.saveSlot(8, "invalid"), /slot/);
    second.saveSlot(0, "");
    assert.equal(second.loadSlot(0), true);
    assert.throws(() => second.saveSlot(0, "Name\n"), /characters/);
    assert.throws(() => second.saveSlot(0, "a".repeat(21)), /characters/);
});

test("Tribes rejects invalid saves and isolates classic progress and preferences", () => {
    const storage = memoryStorage();
    storage.setItem("lemmings.vga.progress.v1", JSON.stringify({ level: 50 }));
    storage.setItem("js-lemmings.progress.lemmings-2", "broken");
    const progress = new TribesProgress({ storage });
    assert.equal(progress.campaign.tribe, 1);
    assert.equal(progress.campaign.records.length, 120);
    assert.throws(() => progress.recordResult(12, 0, 10, 1), /position/);
    assert.throws(() => progress.recordResult(0, 0, 61, 1), /result/);
    const preferences = new TribesPreferences({ storage });
    preferences.update({ music: false, mono: true });
    assert.equal(new TribesPreferences({ storage }).value.music, false);
    assert.equal(new TribesPreferences({ storage }).value.mono, true);
    assert.equal(new TribesProgress({ storage }).campaign.records[0].saved, 0);
});

test("the original two endings require all levels and distinguish gold pieces and final survivors", () => {
    const progress = new TribesProgress({ storage: memoryStorage() });
    assert.equal(progress.completion(), null);
    assert.equal(progress.firstUnfinishedLevel(0), 0);
    assert.equal(progress.canAward(0, 9), false);
    for (let tribe = 0; tribe < 12; tribe++)
        for (let level = 0; level < 10; level++) progress.recordResult(tribe, level, 30, 3);
    assert.equal(progress.canAward(0, 9), true);
    assert.equal(progress.firstUnfinishedLevel(0), 9);
    assert.equal(progress.completion(), "ark");
    progress.campaign.records[119].saved = 29;
    assert.equal(progress.completion(), "tough");
    progress.campaign.records[119].saved = 30;
    progress.campaign.records[0].medal = 2;
    assert.equal(progress.completion(), "tough");
    progress.resetCampaign();
    assert.equal(progress.completion(), null);
    assert.equal(progress.campaign.tribe, 1);
});
