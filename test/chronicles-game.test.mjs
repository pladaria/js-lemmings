import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fetchChroniclesAsset } from "./chronicles-local-fetch.mjs";
import { ChroniclesGame, ChroniclesScreen } from "../src/engines/chronicles/game.mjs";
import { ChroniclesCampaign } from "../src/engines/chronicles/campaign.mjs";
import { ReplayCommand } from "../src/engines/chronicles/replay/commands.mjs";
import { LevelEndPhase } from "../src/engines/chronicles/ending.mjs";
import { loadEngine } from "../src/engines/index.mjs";
import definition from "../src/games/the-lemmings-chronicles/configuration.mjs";

function harness({
    fetch: fetchResource = null,
    wallTime = () => Date.now(),
    startup = false,
} = {}) {
    const values = new Map(),
        storage = {
            getItem: (key) => values.get(key) ?? null,
            setItem: (key, value) => values.set(key, value),
        };
    const document = new EventTarget();
    document.defaultView = new EventTarget();
    const canvas = new EventTarget(),
        captures = new Set(),
        frames = [],
        scheduled = new Map(),
        exits = [],
        errors = [];
    let nextFrame = 0;
    Object.assign(canvas, {
        width: 320,
        height: 200,
        style: { cursor: "default" },
        ownerDocument: document,
        focus() {},
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 400 }),
        getContext: () => ({
            createImageData: (width, height) => ({
                width,
                height,
                data: new Uint8ClampedArray(width * height * 4),
            }),
            putImageData: ({ width, height }) => frames.push([width, height]),
        }),
        setPointerCapture: (id) => captures.add(id),
        hasPointerCapture: (id) => captures.has(id),
        releasePointerCapture: (id) => captures.delete(id),
    });
    const game = new ChroniclesGame(canvas, {
        definition,
        audio: null,
        startup,
        storage,
        wallTime,
        fetch: fetchResource ?? fetchChroniclesAsset,
        onExit: () => exits.push(true),
        onError: (error) => errors.push(error),
        requestFrame: (callback) => {
            scheduled.set(++nextFrame, callback);
            return nextFrame;
        },
        cancelFrame: (id) => scheduled.delete(id),
    });
    const settle = () => {
        for (let count = 0; game.frontend?.transition; count++) {
            assert.ok(count < 200, "frontend palette transition must terminate");
            game.frontend.step();
        }
    };
    const start = game.start.bind(game);
    game.start = async () => {
        await start();
        settle();
    };
    const key = (code, key = "") => {
        const event = Object.assign(new Event("keydown", { cancelable: true }), { code, key });
        canvas.dispatchEvent(event);
        assert.equal(event.defaultPrevented, true);
    };
    const pointer = (type, options = {}) => {
        const event = Object.assign(new Event(type, { cancelable: true }), {
            clientX: 200,
            clientY: 100,
            pointerType: "mouse",
            pointerId: 1,
            button: 0,
            buttons: 0,
            ...options,
        });
        canvas.dispatchEvent(event);
        return event;
    };
    const tick = async (count = 1) => {
        for (let i = 0; i < count; i++) game.tick();
        await game.frontend?.pending;
        await game.observed;
        for (let count = 0; game.results?.fade || game.results?.pending; count++) {
            assert.ok(count < 300, "result palette transition must terminate");
            if (game.results.pending) await game.results.pending;
            else game.results.step();
        }
        if (game.screen === ChroniclesScreen.MENU) settle();
    };
    return {
        game,
        canvas,
        document,
        captures,
        frames,
        scheduled,
        exits,
        errors,
        values,
        key,
        pointer,
        tick,
    };
}

test("Chronicles loads lazily and keeps original menu and level resolutions", async () => {
    assert.equal(await loadEngine("chronicles"), ChroniclesGame);
    const h = harness();
    await h.game.start();
    assert.equal(h.game.screen, ChroniclesScreen.MENU);
    assert.deepEqual(h.frames.at(-1), [320, 240]);
    h.pointer("pointerenter");
    assert.equal(h.canvas.style.cursor, "none");
    h.pointer("pointerleave");
    assert.equal(h.canvas.style.cursor, "default");
    h.pointer("pointerdown", { button: 2, buttons: 2, clientX: 240, clientY: 100 });
    assert.equal(
        h.game.frontend.scene.animation.action,
        null,
        "right-click replay input belongs to tribe maps, not title figures",
    );
    h.pointer("pointerup", { button: 2, buttons: 0 });
    h.key("F3");
    await h.tick();
    assert.equal(h.game.frontend.state, "options");
    h.key("Escape");
    await h.tick();
    assert.equal(h.game.frontend.state, "title");
    h.key("Escape");
    assert.equal(h.exits.length, 1);
    await h.game.startLevel({ id: 1, tribe: 1, level: 1, population: 20, adults: false });
    h.game.render();
    assert.deepEqual(h.frames.at(-1), [320, 200]);
    assert.equal(h.game.session.world.population.unreleased, 20);
    h.key("Escape");
    await h.tick(3);
    h.game.render();
    assert.equal(h.game.screen, ChroniclesScreen.MENU);
    assert.equal(h.game.frontend.state, "tribe");
    assert.deepEqual(h.frames.at(-1), [320, 240]);
    assert.deepEqual(h.errors, []);
    h.game.destroy();
    assert.equal(h.scheduled.size, 0);
});

test("normal gameplay waits three retraces and held right-click uses one retrace", async () => {
    const h = harness();
    await h.game.start();
    await h.game.startLevel({ id: 1, tribe: 1, level: 1, population: 20 });
    assert.equal(h.game.session.world.ticks, 0);
    await h.tick(2);
    assert.equal(h.game.session.world.ticks, 0);
    await h.tick();
    assert.equal(h.game.session.world.ticks, 1);
    h.pointer("pointerdown", { button: 2, buttons: 2 });
    await h.tick(3);
    assert.equal(h.game.session.input.fastForward, true);
    const ticks = h.game.session.world.ticks;
    await h.tick(3);
    assert.equal(h.game.session.world.ticks, ticks + 3);
    h.pointer("pointerup", { button: 2, buttons: 0 });
    await h.tick();
    assert.equal(h.game.session.input.fastForward, false);
    const normal = h.game.session.world.ticks;
    await h.tick(2);
    assert.equal(h.game.session.world.ticks, normal);
    await h.tick();
    assert.equal(h.game.session.world.ticks, normal + 1);
    h.game.destroy();
});

test("a level result is saved after presentation and returns to its tribe map", async () => {
    const h = harness();
    await h.game.start();
    await h.game.startLevel({ id: 101, tribe: 2, level: 1, population: 20, adults: false });
    const world = h.game.session.world;
    world.population.rescued = 7;
    world.population.unreleased = 3;
    world.ending.reason = 1;
    world.ending.phase = LevelEndPhase.COMPLETE;
    await h.tick(3);
    assert.equal(h.game.screen, ChroniclesScreen.RESULTS);
    assert.equal(h.game.progress.campaign.level(2, 1), 0);
    assert.equal(h.game.results.current.type, "result");
    h.pointer("pointerdown", { buttons: 1 });
    await h.tick();
    await h.game.observed;
    assert.equal(h.game.screen, ChroniclesScreen.MENU);
    assert.equal(h.game.frontend.state, "tribe");
    assert.equal(h.game.progress.campaign.level(2, 1), 10);
    const saved = JSON.parse(h.values.get("js-lemmings.progress.the-lemmings-chronicles"));
    assert.equal(new ChroniclesCampaign(saved.campaign).level(2, 1), 10);
    assert.equal(h.game.frontend.scene.selectedLevel, 2);
    h.game.destroy();
});

test("practice suppresses results and never records a campaign level", async () => {
    const h = harness();
    await h.game.start();
    await h.game.startLevel({ id: 990, population: 10, practice: true });
    h.game.session.world.ending.phase = LevelEndPhase.COMPLETE;
    h.game.session.world.ending.reason = 1;
    await h.tick(3);
    await h.game.observed;
    assert.equal(h.game.screen, ChroniclesScreen.MENU);
    assert.equal(h.game.frontend.state, "title");
    assert.equal(h.game.progress.campaign.completedLevels, 0);
    assert.equal(h.game.loading, false);
    h.game.destroy();
});

test("switching screens and destroying the engine release every pointer and listener", async () => {
    const h = harness();
    await h.game.start();
    h.pointer("pointerdown", { buttons: 1 });
    assert.equal(h.captures.size, 1);
    h.document.defaultView.dispatchEvent(new Event("blur"));
    assert.equal(h.captures.size, 0);
    await h.game.startLevel({ id: 1, tribe: 1, level: 1, population: 20 });
    h.pointer("pointerdown", { button: 1, buttons: 4 });
    assert.equal(h.captures.size, 1);
    h.game.destroy();
    assert.equal(h.captures.size, 0);
    h.game.destroy();
    h.pointer("pointerdown", { buttons: 1 });
    assert.equal(h.captures.size, 0);
    assert.equal(h.canvas.style.cursor, "default");
    assert.equal(h.scheduled.size, 0);
});

test("destroyed startup and stale level loads cannot restore old screens", async () => {
    let release;
    const pending = new Promise((resolve) => {
        release = resolve;
    });
    const h = harness({
        fetch: async (url) => {
            await pending;
            return { ok: true, arrayBuffer: async () => readFile(url) };
        },
    });
    const starting = h.game.start();
    h.game.destroy();
    release();
    await assert.rejects(starting, { name: "AbortError" });
    assert.equal(h.scheduled.size, 0);
    assert.deepEqual(h.frames, []);
});

test("R replays the same native level before handing control back to the player", async () => {
    const h = harness();
    await h.game.start();
    await h.game.startLevel({ id: 2, tribe: 1, level: 2, population: 20 });
    const snapshot = () => ({
        actors: h.game.session.world.lemmings.map((actor) => [
            actor.id,
            actor.motion.x,
            actor.motion.y,
            actor.motion.pose,
            actor.nextPose,
            actor.command,
        ]),
        released: h.game.session.world.population.released,
        unreleased: h.game.session.world.population.unreleased,
    });
    const recorded = [];
    h.key("F4");
    for (let tick = 0; tick < 10; tick++) {
        await h.tick(3);
        recorded.push(snapshot());
    }
    h.key("KeyR");
    await h.tick(3);
    assert.equal(h.game.session.world.ticks, 0);
    assert.equal(h.game.session.replay.playing, true);
    for (const expected of recorded) {
        h.game.session.step();
        assert.deepEqual(snapshot(), expected);
    }
    h.game.session.step();
    assert.equal(h.game.session.replay.playing, false);
    assert.equal(h.game.session.world.learner, true);
    assert.equal(h.game.session.input.requests.length, 0, "recorded R does not restart forever");
    h.game.destroy();
});

test("all five original demonstrations execute their full native tutorial messages", async () => {
    const h = harness();
    await h.game.start();
    for (let id = 995; id <= 999; id++) {
        await h.game.startDemonstration(id);
        const session = h.game.session;
        assert.equal(session.world.learner, true);
        for (
            let tick = 0;
            tick < 4000 && !session.world.finished && !session.input.requests.length;
            tick++
        )
            session.step();
        assert.ok(
            session.world.finished ||
                session.input.requests.some(({ type }) => type === "end-demonstration"),
            `demo ${id} terminates`,
        );
        assert.equal(session.tutorial.index, session.tutorial.messages.length);
        assert.equal(h.game.progress.campaign.completedLevels, 0);
        await h.tick(3);
        assert.equal(h.game.frontend.state, "title");
        assert.equal(h.game.screen, ChroniclesScreen.MENU);
    }
    h.game.destroy();
});

test("the title starts the next original demonstration after 180 whole seconds", async () => {
    let now = 0;
    const h = harness({ wallTime: () => now });
    await h.game.start();
    await h.tick();
    now = 180000;
    await h.tick();
    assert.equal(h.game.screen, ChroniclesScreen.MENU);
    now = 181000;
    await h.tick();
    assert.equal(h.game.selection.id, 996);
    assert.equal(h.game.selection.attract, true);
    h.key("F1");
    await h.tick(3);
    assert.equal(h.game.frontend.state, "title");
    assert.equal(h.game.session, null);
    assert.equal(h.game.progress.campaign.completedLevels, 0);
    h.game.destroy();
});

test("map replay saves require a named game and preserve the overwrite dialog", async () => {
    const h = harness();
    await h.game.start();
    await h.game.startLevel({ id: 1, tribe: 1, level: 1, population: 20 });
    h.key("Escape");
    await h.tick(3);
    h.game.saveReplay(1);
    assert.equal(h.game.frontend.dialog.kind, "unavailable");
    const frozenHover = h.game.frontend.scene.hover;
    h.game.frontend.move({ x: 246, y: 112 });
    assert.equal(h.game.frontend.scene.hover, frozenHover, "a modal freezes the underlying map");
    h.key("Enter");
    assert.equal(h.game.frontend.dialog, null);
    h.game.progress.saveSlot(0, "Player");
    h.game.saveReplay(1);
    const scope = { slot: 0, levelId: 1, adults: false };
    assert.equal(h.game.replays.has(scope), true);
    const before = h.game.replays.read(scope).at(-1).tick;
    h.game.lastRecording.recording.tick += 5;
    h.game.saveReplay(1);
    assert.equal(h.game.frontend.dialog.kind, "overwrite");
    h.key("KeyN", "n");
    assert.equal(h.game.replays.read(scope).at(-1).tick, before);
    h.game.saveReplay(1);
    h.key("KeyY", "Y");
    assert.equal(h.game.replays.read(scope).at(-1).tick, before + 5);
    const polygon = definition.frontend.tribes[1].regions[2],
        xs = polygon.filter((_, index) => index % 2 === 0),
        ys = polygon.filter((_, index) => index % 2 === 1),
        x = (Math.min(...xs) + Math.max(...xs)) / 2,
        y = (Math.min(...ys) + Math.max(...ys)) / 2;
    h.pointer("pointerdown", {
        button: 2,
        buttons: 2,
        clientX: x * 2,
        clientY: (y * 400) / h.canvas.height,
    });
    await h.tick();
    assert.equal(h.game.screen, ChroniclesScreen.LEVEL);
    assert.equal(h.game.selection.replay, true);
    assert.equal(h.game.session.replay.playing, true);
    assert.equal(h.game.session.world.learner, true);
    h.game.destroy();
});

test("browser startup keeps logos and intro before the title and accepts fresh input", async () => {
    const { game, key, tick } = harness({ startup: true });
    try {
        await game.start();
        assert.equal(game.screen, ChroniclesScreen.STARTUP);
        assert.equal(game.startup.current.picture, "psy");
        assert.deepEqual([game.startup.render().width, game.startup.render().height], [320, 240]);
        while (game.startup.phase === "fade-in") await tick();
        key("Escape");
        assert.equal(game.screen, ChroniclesScreen.STARTUP);
        while (game.screen === ChroniclesScreen.STARTUP) await tick();
        assert.equal(game.frontend.state, "title");
        assert.equal(game.startup, null);
    } finally {
        game.destroy();
    }
});

test("replay badge animation follows retraces even during pause and fast forward", async () => {
    const h = harness();
    await h.game.start();
    await h.game.startLevel(
        { id: 1, tribe: 1, level: 1, population: 20 },
        { replay: [{ tick: 10000, type: ReplayCommand.POPULATION, count: 20 }] },
    );
    const session = h.game.session;
    await h.tick(2);
    assert.equal(session.statusBadge.visible, false);
    await h.tick();
    assert.equal(session.statusBadge.visible, true);
    assert.equal(session.statusBadge.imageIndex, 6);
    session.world.paused = true;
    await h.tick(7);
    assert.equal(session.statusBadge.imageIndex, 7);
    assert.equal(session.statusBadge.visible, true);
    session.input.fastForward = true;
    await h.tick(10);
    assert.equal(session.statusBadge.visible, true);
    assert.equal(session.statusBadge.imageIndex, 6);
    h.game.destroy();
});
