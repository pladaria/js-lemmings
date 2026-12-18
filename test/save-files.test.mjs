import assert from "node:assert/strict";
import { test } from "node:test";

import { GAMES } from "../src/catalog.mjs";
import { ChroniclesReplayStore } from "../src/engines/chronicles/replay/storage.mjs";
import { ChroniclesPreferences, ChroniclesProgress } from "../src/engines/chronicles/progress.mjs";
import { ProgressStore } from "../src/engines/classic/progress.mjs";
import { TribesPreferences, TribesProgress } from "../src/engines/tribes/progress.mjs";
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
    new TribesPreferences({ storage: source }).update({ music: false });
    new ChroniclesPreferences({ storage: source }).update({ adults: true });
    new ChroniclesReplayStore({ storage: source }).save(
        { slot: 7, levelId: 201, adults: true },
        { tick: 20, events: [] },
    );
    source.setItem("js-lemmings.settings.revolution", JSON.stringify({ aspectRatio: "4:3" }));
    source.setItem(
        "js-lemmings.progress.revolution",
        JSON.stringify({ version: 1, best: { 0: 5 } }),
    );
    const expected = new Map(source.values);
    for (const other of [
        "js-lemmings.settings",
        "js-lemmings.preferences.unknown",
        "js-lemmings.progress.unknown",
        "unrelated",
    ])
        source.setItem(other, "unrelated data");

    const file = exportSaves(source);
    assert.doesNotMatch(file, /[\r\n]/);
    assert.equal(Object.keys(JSON.parse(file)).length, 13);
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

test("in-game exports include only the selected game, even when it only has preferences", () => {
    const storage = memoryStorage();
    storage.setItem(key, JSON.stringify(save));
    assert.equal(exportSaves(storage, "lemmings-2"), null);
    new TribesPreferences({ storage }).update({ sensitivity: 2, effects: false });
    const preferences = "js-lemmings.preferences.lemmings-2";
    assert.deepEqual(Object.keys(JSON.parse(exportSaves(storage, "lemmings-2"))), [preferences]);
    const tribes = new TribesProgress({ storage });
    tribes.saveSlot(2, "My slot");
    const file = exportSaves(storage, "lemmings-2");
    assert.deepEqual(Object.keys(JSON.parse(file)), [
        "js-lemmings.progress.lemmings-2",
        preferences,
    ]);
    assert.deepEqual(JSON.parse(exportSaves(storage, "lemmings")), { [key]: save });

    const target = memoryStorage();
    target.setItem(key, "untouched");
    new TribesPreferences({ storage: target }).update({ sensitivity: 0 });
    importSaves(file, target);
    assert.equal(target.getItem(key), "untouched");
    assert.equal(new TribesPreferences({ storage: target }).value.sensitivity, 2);
    assert.equal(new TribesProgress({ storage: target }).loadSlot(2), true);
});

test("display settings follow their game in individual and combined backups", () => {
    const source = memoryStorage();
    const classic = "js-lemmings.settings.lemmings";
    const tribes = "js-lemmings.settings.lemmings-2";
    const display = { aspectRatio: true, integerScale: true, crtEffect: false };
    source.setItem(classic, JSON.stringify(display));
    source.setItem(tribes, JSON.stringify({ crtEffect: true }));
    source.setItem("js-lemmings.settings", JSON.stringify(display));
    const file = exportSaves(source, "lemmings");
    assert.deepEqual(JSON.parse(file), { [classic]: display });
    assert.deepEqual(JSON.parse(exportSaves(source)), {
        [classic]: display,
        [tribes]: { crtEffect: true },
    });
    const target = memoryStorage();
    target.setItem(tribes, "untouched");
    importSaves(file, target);
    assert.equal(target.getItem(classic), JSON.stringify(display));
    assert.equal(target.getItem(tribes), "untouched");
    assert.throws(() => importSaves(JSON.stringify({ [classic]: { aspectRatio: "4:3" } }), target));
    assert.equal(target.getItem(classic), JSON.stringify(display));
});

test("Revolution exports and restores legacy settings under the current key", () => {
    const storage = memoryStorage();
    const settings = {
        music: 0.5,
        effects: 1,
        language: 4,
        controls: { mode: 2, reversed: false },
    };
    const currentKey = "js-lemmings.settings.revolution";
    const oldKey = currentKey + "-2000";
    storage.setItem(oldKey, JSON.stringify(settings));
    assert.deepEqual(JSON.parse(exportSaves(storage, "revolution")), { [currentKey]: settings });
    const target = memoryStorage();
    importSaves(JSON.stringify({ [oldKey]: settings }), target);
    assert.equal(target.getItem(currentKey), JSON.stringify(settings));
    assert.equal(target.getItem(oldKey), null);
});

test("mixed imports apply only valid keys, even within the same game", () => {
    const storage = memoryStorage();
    const preferences = "js-lemmings.preferences.lemmings-2";
    const progress = "js-lemmings.progress.lemmings-2";
    const settings = { version: 1, value: { mono: true } };
    storage.setItem(progress, "untouched");
    storage.setItem("js-lemmings.settings", "global");
    importSaves(
        JSON.stringify({
            [key]: save,
            [progress]: { version: 1 },
            [preferences]: settings,
            "js-lemmings.settings": { crtEffect: false },
            "js-lemmings.settings.revolution": { music: 2 },
            "js-lemmings.replays.the-lemmings-chronicles": { version: 1, recordings: [null] },
            unrelated: save,
        }),
        storage,
    );
    assert.deepEqual(Object.fromEntries(storage.values), {
        [key]: JSON.stringify(save),
        [progress]: "untouched",
        [preferences]: JSON.stringify(settings),
        "js-lemmings.settings": "global",
    });
});

test("files without any valid keys are rejected before the first write", () => {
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
        JSON.stringify({ "js-lemmings.settings": save }),
        JSON.stringify({
            "js-lemmings.preferences.lemmings-2": { version: 1, value: { music: 5 } },
        }),
        JSON.stringify(data),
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
