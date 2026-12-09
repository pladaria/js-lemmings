import assert from "node:assert/strict";
import { test } from "node:test";
import { GAMES } from "../src/catalog.mjs";
import { readGameProgress } from "../src/launcher/progress.mjs";
import { GameSelector } from "../src/launcher/game-selector.mjs";
import { ProgressStore } from "../src/engines/classic/progress.mjs";
import { TribesProgress } from "../src/engines/tribes/progress.mjs";

const game = (id) => GAMES.find((entry) => entry.id === id);
function memoryStorage() {
    const values = new Map();
    return {
        values,
        getItem: (key) => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, value),
    };
}
function classicSave(storage, id, levels) {
    const entry = game(id);
    const progress = new ProgressStore(
        { gameId: id, levelCount: entry.levelCount, musicCount: 1, ...entry.progress },
        storage,
    );
    for (const [level, percent] of levels) progress.complete(level, percent);
    return progress;
}

test("launcher totals and storage keys match each game's campaign configuration", async () => {
    for (const entry of GAMES) {
        const definition = await entry.load();
        const total =
            entry.engine === "classic"
                ? definition.ratings.reduce((count, rating) => count + rating.levels, 0)
                : new TribesProgress({ storage: memoryStorage() }).campaign.records.length;
        assert.equal(entry.levelCount, total, entry.id);
        assert.equal(
            entry.progress?.key ?? `js-lemmings.progress.${entry.id}`,
            definition.progress?.key ?? `js-lemmings.progress.${entry.id}`,
        );
        assert.equal(entry.progress?.legacyKey, definition.progress?.legacyKey);
    }
});

test("classic progress counts distinct completed levels, including gaps and zero-percent results", () => {
    const storage = memoryStorage();
    const progress = classicSave(storage, "lemmings", [
        [0, 100],
        [29, 80],
        [119, 90],
        [50, 0],
    ]);
    progress.complete(29, 100);
    progress.select(110);
    assert.deepEqual(readGameProgress(game("lemmings"), storage), { completed: 4, total: 120 });
    assert.deepEqual(readGameProgress(game("oh-no-more-lemmings"), storage), {
        completed: 0,
        total: 100,
    });
    classicSave(storage, "xmas-1991", [[3, 100]]);
    assert.deepEqual(readGameProgress(game("xmas-1991"), storage), { completed: 1, total: 4 });
});

test("legacy Lemmings progress is read without writing and the new key takes precedence", () => {
    const storage = memoryStorage();
    const legacy = JSON.stringify({ version: 1, level: 30, unlocked: 119, best: { 29: 80 } });
    storage.setItem("lemmings.vga.progress.v1", legacy);
    const before = [...storage.values];
    assert.deepEqual(readGameProgress(game("lemmings"), storage), { completed: 1, total: 120 });
    assert.deepEqual([...storage.values], before);
    storage.setItem("js-lemmings.progress.lemmings", JSON.stringify({ version: 1, level: 99 }));
    assert.deepEqual(readGameProgress(game("lemmings"), storage), { completed: 0, total: 120 });
});

test("Tribes counts all campaign records across tribes without adding save slots or practice", () => {
    const storage = memoryStorage();
    const progress = new TribesProgress({ storage });
    for (const [tribe, level] of [
        [0, 9],
        [3, 0],
        [8, 6],
        [11, 9],
    ])
        progress.recordResult(tribe, level, 55, 3);
    progress.saveSlot(0, "Long campaign");
    progress.resetCampaign();
    progress.recordResult(1, 0, 1, 1);
    assert.deepEqual(readGameProgress(game("lemmings-2"), storage), { completed: 1, total: 120 });
    progress.loadSlot(0);
    assert.deepEqual(readGameProgress(game("lemmings-2"), storage), { completed: 4, total: 120 });
    for (let tribe = 0; tribe < 12; tribe++)
        for (let level = 0; level < 10; level++) progress.recordResult(tribe, level, 60, 3);
    assert.deepEqual(readGameProgress(game("lemmings-2"), storage), {
        completed: 120,
        total: 120,
    });
});

test("invalid, missing or unavailable storage cannot break the selector or inflate progress", () => {
    const storage = memoryStorage();
    for (const value of ["{", "null", "[]", '{"version":2}', '{"version":1,"level":-1}']) {
        storage.setItem("js-lemmings.progress.lemmings", value);
        assert.equal(readGameProgress(game("lemmings"), storage).completed, 0);
    }
    storage.setItem(
        "js-lemmings.progress.lemmings",
        JSON.stringify({
            version: 1,
            level: 2,
            best: { 1: 80, "01": 90, 119: 100, 120: 100, "-1": 100, x: 100, 2: 101, 3: -1 },
        }),
    );
    assert.equal(readGameProgress(game("lemmings"), storage).completed, 2);
    const progress = new TribesProgress({ storage });
    progress.recordResult(0, 0, 60, 3);
    progress.campaign.records[1].medal = 4;
    progress.persist();
    assert.equal(readGameProgress(game("lemmings-2"), storage).completed, 0);
    assert.equal(
        readGameProgress({ id: "pending", supported: false, levelCount: 10 }, storage),
        null,
    );
    const blocked = {
        getItem() {
            throw new Error("Storage denied");
        },
    };
    assert.equal(readGameProgress(game("lemmings"), blocked).completed, 0);
});

class Element extends EventTarget {
    constructor(name, document) {
        super();
        this.tagName = name;
        this.ownerDocument = document;
        this.children = [];
        this.attributes = {};
    }
    append(...children) {
        this.children.push(...children);
    }
    replaceChildren(...children) {
        this.children = children;
    }
    setAttribute(name, value) {
        this.attributes[name] = value;
    }
    focus() {}
}

test("cards refresh accessible progress beneath their title on return and cross-tab updates", () => {
    const storage = memoryStorage();
    const document = {
        defaultView: new EventTarget(),
        createElement: (name) => new Element(name, document),
    };
    const root = new Element("section", document);
    const entry = {
        ...game("lemmings"),
        load() {
            assert.fail("Selector loaded the game");
        },
    };
    const selector = new GameSelector(root, [entry], () => {}, null, { storage });
    const card = selector.buttons.get("lemmings");
    assert.equal(card.button.children[1].textContent, "Lemmings");
    assert.equal(card.button.children[2].className, "game-progress");
    assert.equal(card.progressLabel.textContent, "Levels completed: 0/120");
    assert.equal(card.progressBar.max, 120);
    assert.equal(card.progressBar.value, 0);
    classicSave(storage, "lemmings", [
        [14, 100],
        [119, 80],
    ]);
    selector.show("lemmings");
    assert.equal(card.progressLabel.textContent, "Levels completed: 2/120");
    assert.equal(card.progressBar.value, 2);
    assert.equal(card.progressBar.attributes["aria-valuetext"], "2 of 120 levels completed");
    classicSave(storage, "lemmings", [[0, 90]]);
    document.defaultView.dispatchEvent(new Event("storage"));
    assert.equal(card.progressBar.value, 3);
    selector.destroy();
    storage.values.clear();
    document.defaultView.dispatchEvent(new Event("storage"));
    assert.equal(card.progressBar.value, 3, "Storage listener is removed on destruction");
});
