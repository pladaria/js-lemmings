import assert from "node:assert/strict";
import { test } from "node:test";

import { GAMES } from "../src/catalog.mjs";
import { ChroniclesProgress } from "../src/engines/chronicles/progress.mjs";
import { ProgressStore } from "../src/engines/classic/progress.mjs";
import { TribesProgress } from "../src/engines/tribes/progress.mjs";
import { exportSaves, importSaves } from "../src/launcher/save-files.mjs";

function memoryStorage() {
    const values = new Map();
    return {
        values,
        getItem: (key) => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, value),
        removeItem: (key) => values.delete(key),
    };
}

const key = "js-lemmings.progress.lemmings";
const legacy = "lemmings.vga.progress.v1";
const save = { version: 1, level: 2, best: { 1: 80 } };

test("a single file restores all editions, including named slots and the active slot", () => {
    const source = memoryStorage();
    for (const game of GAMES.filter((entry) => entry.engine === "classic")) {
        const progress = new ProgressStore(
            { gameId: game.id, levelCount: game.levelCount, musicCount: 1, ...game.progress },
            source,
        );
        progress.complete(game.levelCount - 1, 100);
    }
    const tribes = new TribesProgress({ storage: source });
    tribes.recordResult(2, 0, 40, 2);
    tribes.saveSlot(1, "Tribes");
    tribes.resetCampaign();
    const chronicles = new ChroniclesProgress({ storage: source });
    chronicles.recordResult(3, 1, 23);
    chronicles.saveSlot(7, "Egypt");
    const expected = new Map(source.values);
    for (const other of [
        "js-lemmings.settings",
        "js-lemmings.preferences.lemmings-2",
        "js-lemmings.replays.the-lemmings-chronicles",
        "unrelated",
    ])
        source.setItem(other, "unrelated data");

    const file = exportSaves(source);
    assert.doesNotMatch(file, /[\r\n]/);
    assert.equal(Object.keys(JSON.parse(file)).length, 8);
    const target = memoryStorage();
    target.setItem(key, "old value");
    importSaves(file, target);
    assert.deepEqual(target.values, expected);
    assert.equal(new TribesProgress({ storage: target }).loadSlot(1), true);
    assert.equal(new ChroniclesProgress({ storage: target }).activeSlot, 7);
});

test("legacy saves use the current key and partial imports preserve other games", () => {
    const storage = memoryStorage();
    assert.equal(exportSaves(storage), null);
    storage.setItem(legacy, JSON.stringify(save));
    const file = exportSaves(storage);
    assert.deepEqual(JSON.parse(file), { [key]: save });
    assert.equal(storage.getItem(key), null);
    const newer = { ...save, level: 3 };
    storage.setItem(key, JSON.stringify(newer));
    assert.deepEqual(JSON.parse(exportSaves(storage)), { [key]: newer });
    const other = "js-lemmings.progress.xmas-1991";
    storage.setItem(other, JSON.stringify(newer));
    importSaves(file, storage);
    assert.equal(storage.getItem(other), JSON.stringify(newer));
    assert.equal(storage.getItem(key), JSON.stringify(save));
});

test("invalid files, keys and snapshots are rejected before the first write", () => {
    const storage = memoryStorage();
    const tribes = new TribesProgress({ storage });
    tribes.saveSlot(0, "Test");
    const data = JSON.parse(exportSaves(storage));
    data["js-lemmings.progress.lemmings-2"].slots[0].campaign.records[1].saved = 61;
    storage.setItem = () => assert.fail("unexpected write");
    for (const file of [
        "{",
        "null",
        "[]",
        "{}",
        JSON.stringify({ [key]: save, "js-lemmings.settings": save }),
        JSON.stringify({ [key]: save, ...data }),
        JSON.stringify({ [key]: { ...save, version: 2 } }),
        JSON.stringify({ [key]: { ...save, level: 120 } }),
        JSON.stringify({ [key]: { ...save, best: { 0: 101 } } }),
    ])
        assert.throws(() => importSaves(file, storage), /Invalid saved game|Expected|JSON/);
});

test("a failed import restores previous values and removes newly added saves", () => {
    const storage = memoryStorage();
    storage.setItem(key, "original");
    const backup = JSON.stringify({
        [key]: save,
        "js-lemmings.progress.xmas-1991": save,
        "js-lemmings.progress.xmas-1992": save,
    });
    const write = storage.setItem;
    storage.setItem = (key, value) => {
        if (key.endsWith("1992")) throw new Error("Quota exceeded");
        write(key, value);
    };
    assert.throws(() => importSaves(backup, storage), /Quota exceeded/);
    assert.deepEqual([...storage.values], [[key, "original"]]);
});
