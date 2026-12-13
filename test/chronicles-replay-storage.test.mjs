import assert from "node:assert/strict";
import test from "node:test";
import { ChroniclesReplayStore } from "../src/engines/chronicles/replay/storage.mjs";
import { ReplayCommand } from "../src/engines/chronicles/replay/commands.mjs";
import { ChroniclesKey } from "../src/engines/chronicles/input/keys.mjs";

function storage() {
    const values = new Map();
    return {
        getItem: (key) => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, value),
        values,
    };
}
const recording = {
    tick: 20,
    events: [
        { tick: 0, type: ReplayCommand.POPULATION, count: 20 },
        { tick: 10, type: ReplayCommand.ACTOR_ACTION, actorId: 1, action: 4 },
    ],
};

test("saved replays remain independent by named slot, tribe level and Adults/Kids", () => {
    const memory = storage(),
        store = new ChroniclesReplayStore({ storage: memory }),
        scope = { slot: 0, levelId: 101, adults: false };
    store.save(scope, recording);
    assert.equal(store.has(scope), true);
    for (const other of [
        { ...scope, slot: 1 },
        { ...scope, adults: true },
        { ...scope, levelId: 1 },
        { ...scope, slot: null },
    ])
        assert.equal(store.has(other), false);
    const restored = new ChroniclesReplayStore({ storage: memory });
    assert.deepEqual(restored.read(scope), [
        ...recording.events,
        { tick: 20, type: ReplayCommand.KEY, scanCode: ChroniclesKey.REPLAY },
    ]);
    const copy = restored.read(scope);
    copy[0].count = 0;
    assert.equal(restored.read(scope)[0].count, 20);
    assert.equal(memory.values.size, 1);
    assert.ok(memory.values.has("js-lemmings.replays.the-lemmings-chronicles"));
});

test("replay replacement and invalid storage records preserve the other saved games", () => {
    const memory = storage(),
        store = new ChroniclesReplayStore({ storage: memory });
    store.save({ slot: 0, levelId: 1 }, recording);
    store.save({ slot: 7, levelId: 230, adults: true }, recording);
    store.save({ slot: 0, levelId: 1 }, { tick: 30, events: recording.events.slice(0, 1) });
    const key = "js-lemmings.replays.the-lemmings-chronicles",
        data = JSON.parse(memory.values.get(key));
    data.recordings.push(
        { slot: 8, levelId: 1, events: recording.events },
        { slot: 1, levelId: 31, events: recording.events },
        { slot: 1, levelId: 1, events: [{ tick: -1, type: "unknown" }] },
    );
    memory.values.set(key, JSON.stringify(data));
    const restored = new ChroniclesReplayStore({ storage: memory });
    assert.equal(restored.recordings.size, 2);
    assert.equal(restored.read({ slot: 0, levelId: 1 }).length, 2);
    assert.equal(restored.has({ slot: 7, levelId: 230, adults: true }), true);
    assert.throws(
        () => restored.save({ slot: 0, levelId: 1 }, { tick: 1, events: recording.events }),
        /out of order/,
    );
});
