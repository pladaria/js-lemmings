import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import definition from "../src/games/lemmings-2/configuration.mjs";
import { TribesGame, TRIBES_RETRACE_HZ } from "../src/engines/tribes/game.mjs";
import { TribesGameInput, tribesPanelCommand } from "../src/engines/tribes/input.mjs";
import { TribesResources } from "../src/engines/tribes/assets/resources.mjs";
import { TribesSimulation } from "../src/engines/tribes/simulation.mjs";
import { adjustTransport, initializeTransport } from "../src/engines/tribes/states/transports.mjs";

const fetchResource = async (url) => ({
    ok: true,
    arrayBuffer: async () => new Uint8Array(await readFile(url)).buffer,
});
const resources = new TribesResources(definition, { fetch: fetchResource });

function browser(t) {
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
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 400 }),
    });
    return { canvas, window, pendingFrames: () => pendingFrames };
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
    assert.equal(input.command, 0);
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
