import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import definition from "../src/games/lemmings-2/configuration.mjs";
import { TribesGame, TRIBES_RETRACE_HZ } from "../src/engines/tribes/game.mjs";
import { TribesGameInput, tribesPanelCommand } from "../src/engines/tribes/input.mjs";
import { TribesResources } from "../src/engines/tribes/assets/resources.mjs";
import { TribesAudioPlayer } from "../src/engines/tribes/audio/player.mjs";
import { CollisionKind } from "../src/engines/tribes/map-flags.mjs";
import { TribesSimulation } from "../src/engines/tribes/simulation.mjs";
import { adjustTransport, initializeTransport } from "../src/engines/tribes/states/transports.mjs";

const fetchResource = async (url) => ({
    ok: true,
    arrayBuffer: async () => new Uint8Array(await readFile(url)).buffer,
});
const resources = new TribesResources(definition, { fetch: fetchResource });

test("leaving the intro stops Sound Blaster audio before loading the next screen", async (t) => {
    let game;
    t.after(() => game?.destroy());
    const state = browser(t);
    game = new TribesGame(state.canvas, { definition, fetch: fetchResource });
    await game.start();
    game.audio.node = { disconnect() {} };
    game.audio.player = new TribesAudioPlayer(game.audio.songs, game.audio.samples, 48000, {
        introSamples: game.audio.introSamples,
    });
    await game.show("intro");
    for (let tick = 0; tick < 193; tick++) game.scene.step();
    assert.equal(game.audio.player.intro.active.id, 62);
    assert.deepEqual(game.scene.step({ escape: true }), { screen: "menu" });
    const showing = game.show("menu");
    assert.equal(game.audio.player.intro.active, null);
    await showing;
    assert.equal(game.screen, "menu");
    await game.show("intro");
    assert.equal(game.audio.player.intro.active, null, "Replay starts without a stale sound");
});

function browser(t) {
    const captured = new Set();
    const installed = new Map();
    const install = (name, value) => {
        installed.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
        Object.defineProperty(globalThis, name, { configurable: true, value, writable: true });
    };
    const document = Object.assign(new EventTarget(), { hidden: false });
    const window = new EventTarget();
    let pendingFrames = 0;
    install("document", document);
    install("window", window);
    install("requestAnimationFrame", () => ++pendingFrames);
    install("cancelAnimationFrame", () => pendingFrames--);
    t.after(() => {
        for (const [name, descriptor] of installed)
            if (descriptor) Object.defineProperty(globalThis, name, descriptor);
            else delete globalThis[name];
    });
    const canvas = Object.assign(new EventTarget(), {
        style: {},
        ownerDocument: document,
        getContext: () => ({
            createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
            putImageData: () => {},
        }),
        focus() {},
        setPointerCapture: (id) => captured.add(id),
        hasPointerCapture: (id) => captured.has(id),
        releasePointerCapture: (id) => captured.delete(id),
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 400 }),
    });
    const pointer = (type, x, y, options = {}) => {
        const event = Object.assign(new Event(type, { cancelable: true }), {
            clientX: x * 2,
            clientY: y * 2,
            pointerId: 1,
            pointerType: "mouse",
            button: 0,
            buttons: type === "pointerup" ? 0 : 1,
            ...options,
        });
        canvas.dispatchEvent(event);
        return event;
    };
    return { canvas, window, captured, pointer, pendingFrames: () => pendingFrames };
}

test("the native browser lifecycle loads menu, briefing and gameplay, then removes its own resources", async (t) => {
    const browserState = browser(t);
    let presented = 0;
    const effect = {
        present: () => presented++,
        sourcePoint: (x, y) => ({ x, y }),
        destroy: () => assert.fail("Shared CRT destroyed"),
    };
    const game = new TribesGame(browserState.canvas, { definition, effect, fetch: fetchResource });
    await game.start();
    assert.equal(game.screen, "menu");
    assert.equal(browserState.pendingFrames(), 1);
    assert.equal(game.canvas.width, 320);
    assert.equal(game.canvas.height, 200);
    await game.dispatch({ screen: "play", tribe: 0 });
    assert.equal(game.screen, "briefing");
    await game.dispatch({ screen: "game" });
    const before = game.simulation.ticks;
    for (let tick = 0; tick < 240; tick++) game.tick();
    assert.equal(game.simulation.ticks - before, 60);
    assert.equal(game.simulation.lemmings.length, 1);
    game.render();
    assert.ok(presented > 0);
    game.pointerClient = { clientX: 100, clientY: 100 };
    assert.deepEqual(game.updateBrowserCursor(), { x: 50, y: 50 });
    assert.equal(game.canvas.style.cursor, "none");
    game.pointerClient = { clientX: 700, clientY: 100 };
    assert.equal(game.updateBrowserCursor(), null);
    assert.equal(game.canvas.style.cursor, "default");
    game.destroy();
    game.destroy();
    assert.equal(browserState.pendingFrames(), 0);
    assert.equal(game.resources.repository.destroyed, true);
    assert.equal(game.listeners.length, 0);
    assert.ok(TRIBES_RETRACE_HZ > 70 && TRIBES_RETRACE_HZ < 70.1);
});

test("destroying during initial fetch aborts every pending request without starting a frame loop", async (t) => {
    const state = browser(t);
    let aborted = 0;
    const game = new TribesGame(state.canvas, {
        definition,
        fetch: (url, { signal }) =>
            new Promise((resolve, reject) => {
                signal.addEventListener(
                    "abort",
                    () => {
                        aborted++;
                        reject(new DOMException("Cancelled", "AbortError"));
                    },
                    { once: true },
                );
            }),
    });
    const starting = game.start();
    game.destroy();
    await starting;
    assert.equal(aborted, 7);
    assert.equal(state.pendingFrames(), 0);
});

test("panel hit rectangles and pause/fast-forward toggles keep mouse actions after physics", async () => {
    assert.equal(tribesPanelCommand({ x: 32, y: 170 }), 0);
    assert.equal(tribesPanelCommand({ x: 33, y: 170 }), 1);
    assert.equal(tribesPanelCommand({ x: 256, y: 160 }), 8);
    const simulation = new TribesSimulation(await resources.loadLevel(0), {
        tables: definition.tables,
    });
    const input = new TribesGameInput(simulation);
    input.step({ pointer: { x: 260, y: 165 }, leftPressed: true, leftHeld: true });
    assert.equal(input.command, 8);
    assert.equal(simulation.ticks, 1);
    input.step({});
    assert.equal(simulation.ticks, 1);
    input.step({ pointer: { x: 100, y: 100 }, leftPressed: true });
    assert.equal(input.command, 8);
    assert.equal(simulation.pointer.leftPressed, false);
    assert.equal(simulation.ticks, 1);
    input.step({ pointer: { x: 260, y: 165 }, leftPressed: true });
    assert.equal(input.command, 0);
    assert.equal(simulation.ticks, 1);
    input.step({});
    assert.equal(simulation.ticks, 2);
    input.select(11);
    input.step({});
    assert.equal(simulation.ticks, 5);
    input.step({ pointer: { x: 300, y: 165 }, leftPressed: true });
    input.step({});
    input.step({ pointer: { x: 300, y: 165 }, leftPressed: true });
    assert.equal(simulation.nuking, true);
});

test("fan winding uses retrace samples of the held state latched by the preceding game update", async () => {
    const simulation = new TribesSimulation(await resources.loadLevel(0), {
        tables: definition.tables,
    });
    const input = new TribesGameInput(simulation);
    input.select(10);
    input.sampleFan();
    assert.equal(input.pump.unwinding, true);
    input.step({ leftHeld: true });
    for (let tick = 0; tick < 4; tick++) input.sampleFan();
    assert.equal(input.pump.phase, 5);
    input.select(0);
    assert.equal(input.pump.phase, 0);
    assert.equal(input.pump.unwinding, false);
});

test("transport controls move both grabber sprite parts and the intervening pipe frames", () => {
    const object = {
        type: 7,
        parts: Array.from({ length: 8 }, (_, index) => ({ x: index * 64, y: 50, frame: 0 })),
    };
    initializeTransport(object);
    const mouth = object.transport.part;
    mouth.x = object.transport.minimumX;
    assert.equal(adjustTransport(object, 3), false);
    const last = object.parts.at(-1).x;
    assert.equal(adjustTransport(object, 4), true);
    assert.equal(mouth.x, object.transport.minimumX + 1);
    assert.equal(object.parts.at(-1).x, last + 1);
    assert.equal(object.parts[1].frame, 1);
    assert.equal(object.parts[1].dirty, true);
    mouth.x = object.transport.exitX;
    assert.equal(adjustTransport(object, 4), false);
});

test("pause and fast-forward keys change presentation timers after physics; Escape requests restart", async () => {
    const simulation = new TribesSimulation(await resources.loadLevel(0), {
        tables: definition.tables,
    });
    const input = new TribesGameInput(simulation);
    const actor = simulation.spawn(100, 100);
    simulation.armBomb(actor);
    const timer = actor.bomb.ticksLeft;
    input.step({ codes: ["KeyP"] });
    assert.equal(simulation.ticks, 1);
    assert.equal(actor.bomb.ticksLeft, timer);
    input.step({ codes: ["Enter"] });
    assert.equal(simulation.ticks, 1);
    assert.equal(input.command, 11);
    assert.equal(actor.bomb.ticksLeft, timer - 3);
    assert.equal(input.step({ escape: true }), "restart");
    assert.equal(simulation.ticks, 4);
});

test("the actual briefing transition starts physics and restarting restores the original terrain", async (t) => {
    const { canvas } = browser(t);
    const game = new TribesGame(canvas, { definition, fetch: fetchResource });
    await game.start();
    await game.dispatch({ screen: "play", tribe: 0 });
    game.change({ screen: "game" });
    for (let tick = 0; tick < 160; tick++) {
        game.tick();
        await Promise.resolve();
    }
    assert.equal(game.transition, null);
    assert.equal(game.loading, false);
    assert.ok(game.simulation.ticks > 0);
    const pixels = (await resources.loadLevel(0)).terrain.pixels;
    game.world.terrain.pixels.fill(0);
    const simulation = game.simulation;
    game.change({ screen: "restart" });
    for (let tick = 0; tick < 160; tick++) {
        game.tick();
        await Promise.resolve();
        if (!game.transition) break;
    }
    assert.notEqual(game.simulation, simulation);
    assert.ok(simulation.ticks > 20, "The outgoing level keeps updating during its fade");
    assert.ok(Buffer.from(game.world.terrain.pixels).equals(Buffer.from(pixels)));
    assert.equal(game.practice, false);
    assert.equal(game.screen, "game");
    game.destroy();
});

test("Escape cancels a result without recording; accepting a result commits its survivors and medal", async (t) => {
    const { canvas } = browser(t);
    const game = new TribesGame(canvas, { definition, fetch: fetchResource });
    try {
        await game.start();
        await game.dispatch({ screen: "play", tribe: 0 });
        await game.dispatch({ screen: "game" });
        game.simulation.saved = 12;
        await game.finish();
        assert.equal(game.progress.campaign.records[0].saved, 0);
        await game.dispatch(game.scene.step({ escape: true }));
        assert.equal(game.progress.campaign.records[0].saved, 0);
        game.startLevel(60);
        game.simulation.saved = 12;
        await game.finish();
        const medal = game.scene.medal;
        await game.dispatch({ screen: "menu", resultMedal: medal });
        assert.deepEqual(game.progress.campaign.records[0], { saved: 12, medal });
    } finally {
        game.destroy();
    }
});

async function scrollingGame(t) {
    let game;
    t.after(() => game?.destroy());
    const state = browser(t);
    game = new TribesGame(state.canvas, { definition, fetch: fetchResource });
    await game.start();
    game.world = await game.resources.loadLevel(11);
    game.startLevel(60);
    game.world.panTo(100, 80);
    return { ...state, game };
}

test("the selected-button outline cycles every four retraces during pause and fast-forward", async (t) => {
    const { game } = await scrollingGame(t);
    game.fade.colors.set(game.fade.target);
    const initial = game.fade.target.slice(435, 444);
    game.gameInput.command = 8;
    for (let tick = 0; tick < 3; tick++) game.tick();
    assert.deepEqual(game.fade.colors.subarray(435, 444), initial);
    game.tick();
    assert.deepEqual(
        game.fade.colors.subarray(435, 444),
        Uint8Array.from([...initial.subarray(3), ...initial.subarray(0, 3)]),
    );
    assert.equal(game.simulation.ticks, 0);
    game.gameInput.command = 11;
    for (let tick = 0; tick < 4; tick++) game.tick();
    assert.deepEqual(
        game.fade.colors.subarray(435, 444),
        Uint8Array.from([...initial.subarray(6), ...initial.subarray(0, 6)]),
    );
    assert.equal(game.simulation.ticks, 3);
});

test("middle-button panning uses pixel movement and cannot assign skills or press toolbar buttons", async (t) => {
    const { game, pointer, captured } = await scrollingGame(t);
    let assigned = 0;
    game.simulation.assignSkillAt = () => assigned++;
    game.gameInput.command = 8;
    pointer("pointerdown", 160, 80, { button: 1, buttons: 4 });
    pointer("pointermove", 159, 79, { buttons: 4 });
    assert.deepEqual(game.world.camera, { x: 101, y: 81 });
    pointer("pointerdown", 270, 180, { button: 0, buttons: 5 });
    game.tick();
    assert.equal(game.gameInput.command, 8);
    assert.equal(assigned, 0);
    pointer("pointerup", 270, 180, { button: 0, buttons: 4 });
    assert.equal(game.mapDrag.panning, true);
    pointer("pointerup", 270, 180, { button: 1, buttons: 0 });
    assert.equal(game.mapDrag.active, false);
    assert.equal(captured.size, 0);
});

test("left and single-touch drags pan in both axes without unpausing or assigning", async (t) => {
    const { game, pointer, captured } = await scrollingGame(t);
    const assigned = [];
    game.simulation.assignSkillAt = (...args) => assigned.push(args);
    game.gameInput.command = 8;
    for (const pointerType of ["mouse", "touch"]) {
        game.world.panTo(100, 80);
        pointer("pointerdown", 100, 80, { pointerType });
        pointer("pointermove", 116, 95, { pointerType, button: -1 });
        game.tick();
        pointer("pointerup", 116, 95, { pointerType });
        assert.deepEqual(game.world.camera, { x: 84, y: 65 });
        assert.equal(game.gameInput.command, 8);
        assert.equal(captured.size, 0);
    }
    assert.deepEqual(assigned, []);
});

test("paused field clicks ignore empty space, lemmings and temporary fast-forward", async (t) => {
    const { game, pointer, captured } = await scrollingGame(t);
    const { gameInput, simulation } = game;
    const assigned = [];
    simulation.lemmingsAt = (x) => (x === 216 ? [{}] : []);
    simulation.assignSkillAt = (...args) => assigned.push(args);
    gameInput.select(8);
    for (const pointerType of ["mouse", "touch"]) {
        for (const x of [100, 140]) {
            pointer("pointerdown", x, 80, { pointerType });
            for (let i = 0; i < 4; i++) game.tick();
            pointer("pointerup", x, 80, { pointerType });
            assert.equal(gameInput.command, 8);
            assert.equal(simulation.pointer.leftPressed, false);
        }
    }
    pointer("pointerdown", 100, 80, { button: 2, buttons: 2 });
    assert.equal(gameInput.command, 8);
    pointer("pointerup", 100, 80, { button: 2, buttons: 0 });
    assert.deepEqual(assigned, []);
    assert.equal(simulation.ticks, 0);
    assert.equal(captured.size, 0);
    gameInput.step({ codes: ["KeyP"] });
    assert.equal(gameInput.command, 0);
    gameInput.step({});
    assert.equal(simulation.ticks, 1);
});

test("fan, aiming, transport controls and lemmings keep primary presses", async (t) => {
    const { game, pointer } = await scrollingGame(t);
    const { simulation, gameInput } = game;
    const field = { x: 100, y: 80 };
    assert.ok(gameInput.canPan(field));
    gameInput.command = 10;
    assert.equal(gameInput.canPan(field), false);
    gameInput.command = 0;
    for (const flag of ["archerAvailable", "roperAvailable"]) {
        simulation[flag] = false;
        assert.equal(gameInput.canPan(field), false);
        simulation[flag] = true;
    }
    const assigned = [];
    simulation.lemmingsAt = (x, y) => (x === 216 && y === 176 ? [{}] : []);
    simulation.assignSkillAt = (...args) => assigned.push(args);
    pointer("pointerdown", 100, 80);
    pointer("pointermove", 145, 94, { button: -1 });
    game.tick();
    pointer("pointerup", 145, 94);
    assert.deepEqual(assigned, [[216, 176, 0]]);
    assert.deepEqual(game.world.camera, { x: 100, y: 80 });
    simulation.terrain.cellAt = () => ({ attributes: CollisionKind.TRANSPORT, flags: 0 });
    game.world.collisionObjects[0] = { object: {}, action: 1 };
    assert.equal(gameInput.canPan({ x: 150, y: 95 }), false);
    pointer("pointerdown", 100, 80, { button: 1, buttons: 4 });
    pointer("pointermove", 145, 94, { button: -1, buttons: 4 });
    pointer("pointerup", 145, 94);
    assert.deepEqual(game.world.camera, { x: 55, y: 66 });
});

test("a first touch retains its skill assignment when two-finger panning begins before the next tick", async (t) => {
    const { game, pointer, captured } = await scrollingGame(t);
    const assigned = [];
    game.simulation.lemmingsAt = (x, y) => (x === 216 && y === 176 ? [{}] : []);
    game.simulation.assignSkillAt = (...args) => assigned.push(args);
    const first = { pointerType: "touch", pointerId: 1 };
    const second = { pointerType: "touch", pointerId: 2 };
    pointer("pointerdown", 100, 80, first);
    pointer("pointerdown", 200, 80, second);
    pointer("pointermove", 116, 96, first);
    pointer("pointermove", 216, 96, second);
    assert.deepEqual(game.world.camera, { x: 84, y: 64 });
    assert.equal(game.input.leftHeld, false);
    game.tick();
    assert.deepEqual(assigned, [[216, 176, 0]]);
    pointer("pointerup", 116, 96, first);
    pointer("pointermove", 250, 96, second);
    for (let tick = 0; tick < 4; tick++) game.tick();
    assert.equal(assigned.length, 1);
    assert.deepEqual(game.world.camera, { x: 84, y: 64 });
    pointer("pointerup", 250, 96, second);
    assert.equal(captured.size, 0);
    assert.equal(game.input.mapDragging, false);
});

test("the wheel prefers horizontal scrolling, including pause, and respects limits and Ctrl", async (t) => {
    const { game, canvas } = await scrollingGame(t);
    const wheel = (deltaY, ctrlKey = false) => {
        const event = Object.assign(new Event("wheel", { cancelable: true }), {
            deltaY,
            ctrlKey,
            clientX: 320,
            clientY: 160,
        });
        canvas.dispatchEvent(event);
        return event;
    };
    game.gameInput.command = 8;
    for (const [bounds, axis] of [
        [{ left: 0, right: 320, top: 0, bottom: 160 }, "x"],
        [{ left: 32, right: 160, top: 0, bottom: 320 }, "x"],
        [{ left: 32, right: 160, top: 16, bottom: 144 }, "x"],
        [{ left: 0, right: 320, top: 80, bottom: 80 }, "x"],
        [{ left: 100, right: 100, top: 0, bottom: 160 }, "y"],
    ]) {
        game.world.level = { ...game.world.level, bounds };
        game.world.panTo(100, 80);
        assert.equal(wheel(-120).defaultPrevented, true);
        assert.deepEqual(game.world.camera, { x: 100, y: 80, [axis]: axis === "x" ? 68 : 48 });
        wheel(120);
        assert.deepEqual(game.world.camera, { x: 100, y: 80 });
        assert.equal(wheel(120, true).defaultPrevented, false);
        assert.equal(wheel(0).defaultPrevented, false);
        assert.deepEqual(game.world.camera, { x: 100, y: 80 });
        for (let step = 0; step < 20; step++) wheel(120);
        assert.deepEqual(game.world.camera, {
            x: 100,
            y: 80,
            [axis]: bounds[axis === "x" ? "right" : "bottom"],
        });
        for (let step = 0; step < 20; step++) wheel(-120);
        assert.deepEqual(game.world.camera, {
            x: 100,
            y: 80,
            [axis]: bounds[axis === "x" ? "left" : "top"],
        });
    }
    await game.show("menu");
    assert.equal(wheel(120).defaultPrevented, false);
});

test("trackpad wheel events pan both axes smoothly without assigning skills", async (t) => {
    const { game, canvas } = await scrollingGame(t);
    game.world.level = {
        ...game.world.level,
        bounds: { left: 0, right: 320, top: 0, bottom: 160 },
    };
    const wheel = (deltaX, deltaY, options = {}) => {
        const event = Object.assign(new Event("wheel", { cancelable: true }), {
            deltaX,
            deltaY,
            deltaMode: 0,
            clientX: 320,
            clientY: 160,
            ...options,
        });
        canvas.dispatchEvent(event);
        return event;
    };
    assert.equal(wheel(32, 16).defaultPrevented, true);
    assert.deepEqual(game.world.camera, { x: 112, y: 86 });
    wheel(-32, -16);
    assert.deepEqual(game.world.camera, { x: 100, y: 80 });
    wheel(32, 0);
    assert.deepEqual(game.world.camera, { x: 112, y: 80 });
    game.gameInput.command = 8;
    for (let event = 0; event < 16; event++) wheel(0.5, 0.5);
    assert.deepEqual(game.world.camera, { x: 115, y: 83 });
    assert.equal(wheel(20, 10, { ctrlKey: true }).defaultPrevented, false);
    assert.equal(wheel(20, 10, { clientX: -10 }).defaultPrevented, false);
    assert.deepEqual(game.world.camera, { x: 115, y: 83 });
    assert.equal(game.input.leftPressed, false);
    assert.equal(game.input.leftHeld, false);
    assert.equal(game.mapDrag.active, false);
    await game.show("menu");
    assert.equal(wheel(20, 10).defaultPrevented, false);
});

test("blur, visibility changes, screen transitions and destruction cancel captured map drags", async (t) => {
    const { game, pointer, captured, window } = await scrollingGame(t);
    const start = () => pointer("pointerdown", 160, 80, { button: 1, buttons: 4 });
    start();
    window.dispatchEvent(new Event("blur"));
    assert.equal(captured.size, 0);
    start();
    document.hidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
    assert.equal(captured.size, 0);
    document.hidden = false;
    start();
    game.change({ screen: "restart" });
    assert.equal(captured.size, 0);
    assert.equal(game.input.mapDragging, false);
    start();
    assert.equal(game.mapDrag.active, false);
    game.transition = null;
    game.loading = false;
    start();
    game.destroy();
    assert.equal(captured.size, 0);
});

test("holding right selects FF and releasing restores normal speed", async (t) => {
    const { game, pointer, captured } = await scrollingGame(t);
    pointer("pointerdown", 160, 80, { button: 2, buttons: 2 });
    assert.equal(game.gameInput.command, 11);
    assert.equal(game.input.leftPressed, false);
    assert.equal(captured.size, 1);
    game.tick();
    assert.equal(game.simulation.ticks, 3);
    pointer("pointerup", 160, 80, { button: 2, buttons: 0 });
    assert.equal(game.gameInput.command, 0);
    assert.equal(captured.size, 0);
    for (let tick = 0; tick < 4; tick++) game.tick();
    assert.equal(game.simulation.ticks, 4);
});

test("right down preserves manual FF; right up switches it off", async (t) => {
    const { game, pointer } = await scrollingGame(t);
    const sounds = [];
    game.audio.playEffect = (id) => sounds.push(id);
    pointer("pointerdown", 304, 190);
    game.tick();
    pointer("pointerup", 304, 190);
    assert.equal(game.gameInput.command, 11);
    const count = sounds.length;
    pointer("pointerdown", 160, 80, { button: 2, buttons: 2 });
    assert.equal(game.gameInput.command, 11);
    assert.equal(sounds.length, count);
    pointer("pointerup", 160, 80, { button: 2, buttons: 0 });
    assert.equal(game.gameInput.command, 0);
    assert.equal(sounds.length, count + 1);
});

test("right release outside stops FF; unrelated pointers cannot stop it", async (t) => {
    const { game, pointer, window, captured } = await scrollingGame(t);
    pointer("pointerdown", 160, 80, { button: 2, buttons: 2 });
    pointer("pointermove", 1000, 1000, { button: -1, buttons: 2 });
    window.dispatchEvent(
        Object.assign(new Event("pointerup"), {
            pointerId: 2,
            pointerType: "touch",
            buttons: 0,
        }),
    );
    assert.equal(game.gameInput.command, 11);
    assert.equal(captured.size, 1);
    window.dispatchEvent(Object.assign(new Event("pointerup"), { pointerId: 1, buttons: 0 }));
    assert.equal(game.gameInput.command, 0);
    assert.equal(captured.size, 0);
});

test("FF and middle-button panning share mouse capture in either button order", async (t) => {
    const { game, pointer, captured } = await scrollingGame(t);
    pointer("pointerdown", 160, 80, { button: 2, buttons: 2 });
    pointer("pointermove", 160, 80, { button: 1, buttons: 6 });
    pointer("pointermove", 150, 80, { button: -1, buttons: 6 });
    assert.equal(game.mapDrag.panning, true);
    assert.equal(game.gameInput.command, 11);
    assert.equal(game.world.camera.x, 110);
    pointer("pointermove", 150, 80, { button: 2, buttons: 4 });
    assert.equal(game.gameInput.command, 0);
    assert.equal(game.mapDrag.panning, true);
    assert.equal(captured.size, 1);
    pointer("pointerup", 150, 80, { button: 1, buttons: 0 });
    assert.equal(captured.size, 0);

    pointer("pointerdown", 160, 80, { button: 1, buttons: 4 });
    pointer("pointermove", 160, 80, { button: 2, buttons: 6 });
    assert.equal(game.gameInput.command, 11);
    pointer("pointermove", 160, 80, { button: 1, buttons: 2 });
    assert.equal(game.mapDrag.panning, false);
    assert.equal(game.gameInput.command, 11);
    assert.equal(captured.size, 1);
    pointer("pointerup", 160, 80, { button: 2, buttons: 0 });
    assert.equal(game.gameInput.command, 0);
    assert.equal(captured.size, 0);
});

test("cancelled or missing right-button input cannot leave FF held", async (t) => {
    const { game, pointer, window, captured } = await scrollingGame(t);
    for (const reason of [
        "pointercancel",
        "lostpointercapture",
        "missing-button",
        "blur",
        "hidden",
    ]) {
        pointer("pointerdown", 160, 80, { button: 2, buttons: 2 });
        assert.equal(game.gameInput.command, 11);
        if (reason === "missing-button") pointer("pointermove", 160, 80, { buttons: 0 });
        else if (reason === "blur") window.dispatchEvent(new Event("blur"));
        else if (reason === "hidden") {
            document.hidden = true;
            document.dispatchEvent(new Event("visibilitychange"));
            document.hidden = false;
        } else pointer(reason, 160, 80, { buttons: 0 });
        assert.equal(game.gameInput.command, 0, reason);
        assert.equal(game.fastForwardPointer, null, reason);
        assert.equal(captured.size, 0, reason);
    }
    pointer("pointerdown", 160, 80, { button: 2, buttons: 2 });
    await game.show("menu");
    assert.equal(game.fastForwardPointer, null);
    assert.equal(game.gameInput.command, 0);
    assert.equal(captured.size, 0);
    pointer("pointerdown", 160, 80, { button: 2, buttons: 2 });
    assert.equal(game.gameInput.command, 0, "Right-click on a menu does not select FF");
    game.startLevel(60);
    pointer("pointerdown", 160, 80, { button: 2, buttons: 2 });
    game.change({ screen: "restart" });
    assert.equal(game.gameInput.command, 0);
    assert.equal(captured.size, 0);
});
