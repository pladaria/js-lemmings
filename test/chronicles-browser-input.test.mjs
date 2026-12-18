import assert from "node:assert/strict";
import test from "node:test";
import { fetchChroniclesAsset } from "./chronicles-local-fetch.mjs";
import { ChroniclesResources } from "../src/engines/chronicles/assets/resources.mjs";
import { ChroniclesLevelSession } from "../src/engines/chronicles/level-session.mjs";
import { ChroniclesToolStack, ToolKind } from "../src/engines/chronicles/tools.mjs";
import { LemmingState } from "../src/engines/chronicles/lemming-states.mjs";
import { ToolDirection } from "../src/engines/chronicles/tool-selection.mjs";
import { ToolbarAction } from "../src/engines/chronicles/input/action-types.mjs";
import { ReplayCommand } from "../src/engines/chronicles/replay/commands.mjs";
import { ChroniclesBrowserInput } from "../src/engines/chronicles/input/browser.mjs";
import { ChroniclesViewport } from "../src/engines/chronicles/graphics/viewport.mjs";

function setup(effect = null) {
    const view = new EventTarget();
    const canvas = new EventTarget();
    const captures = new Set();
    Object.assign(canvas, {
        width: 320,
        height: 200,
        style: { cursor: "crosshair" },
        ownerDocument: { defaultView: view },
        focus() {},
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 400 }),
        setPointerCapture: (id) => captures.add(id),
        hasPointerCapture: (id) => captures.has(id),
        releasePointerCapture: (id) => captures.delete(id),
    });
    const events = [];
    const session = {
        viewport: new ChroniclesViewport({ width: 1024, height: 480, startX: 100, startY: 50 }),
        world: { finished: false },
        input: {
            pointer: null,
            canPan: () => false,
            tapField: () => events.push(["tap"]),
            move(point) {
                this.pointer = point;
            },
            press(button) {
                events.push(["press", button]);
            },
            release(button) {
                events.push(["release", button]);
            },
            resetHeld() {
                events.push(["reset"]);
            },
        },
    };
    const input = new ChroniclesBrowserInput(canvas, { getSession: () => session, effect });
    const pointer = (type, options = {}) => {
        const event = Object.assign(new Event(type, { cancelable: true }), {
            pointerId: 1,
            pointerType: "mouse",
            clientX: 300,
            clientY: 120,
            button: -1,
            buttons: 0,
            ...options,
        });
        canvas.dispatchEvent(event);
        return event;
    };
    return { canvas, input, session, events, captures, view, pointer };
}

test("Chronicles mouse drag and wheel/trackpad share pixel-granular map scrolling", () => {
    const h = setup();
    h.pointer("pointerdown", { button: 1, buttons: 4 });
    h.pointer("pointermove", { buttons: 4, clientX: 320, clientY: 130 });
    assert.deepEqual([h.session.viewport.x, h.session.viewport.y], [90, 45]);
    assert.deepEqual(h.events, [], "middle click never assigns an action");
    h.pointer("pointerup");
    assert.equal(h.captures.size, 0);
    h.pointer("wheel", { deltaX: 0, deltaY: 120, deltaMode: 0 });
    assert.equal(h.session.viewport.x, 122);
    h.pointer("wheel", { deltaX: 4, deltaY: 8, deltaMode: 0 });
    assert.deepEqual([h.session.viewport.x, h.session.viewport.y], [124, 48]);
    h.input.destroy();
});

test("Chronicles pans from empty space with a left drag or a single touch", () => {
    for (const pointerType of ["mouse", "touch"]) {
        const h = setup();
        h.session.input.canPan = () => true;
        h.pointer("pointerdown", { pointerType, button: 0, buttons: 1 });
        h.session.input.canPan = () => false;
        h.pointer("pointermove", { pointerType, buttons: 1, clientX: 320, clientY: 130 });
        h.pointer("pointerup", { pointerType, clientX: 320, clientY: 130 });
        assert.deepEqual([h.session.viewport.x, h.session.viewport.y], [90, 45]);
        assert.equal(h.captures.size, 0);
        assert.deepEqual(h.events, []);
        h.session.input.canPan = () => true;
        h.pointer("pointerdown", { pointerType, button: 0, buttons: 1 });
        h.pointer("pointerup", { pointerType });
        assert.deepEqual(h.events, [["tap"]]);
        h.input.destroy();
    }
});

test("two-finger drag keeps the first finger's immediate action assignment", () => {
    const h = setup();
    h.pointer("pointerdown", { pointerType: "touch", pointerId: 1, button: 0, buttons: 1 });
    assert.deepEqual(h.events, [["press", 0]]);
    h.pointer("pointerdown", {
        pointerType: "touch",
        pointerId: 2,
        clientX: 340,
        button: 0,
        buttons: 1,
    });
    assert.deepEqual(h.events, [
        ["press", 0],
        ["release", 0],
    ]);
    h.pointer("pointermove", { pointerType: "touch", pointerId: 1, clientX: 320, buttons: 1 });
    h.pointer("pointermove", { pointerType: "touch", pointerId: 2, clientX: 360, buttons: 1 });
    assert.equal(h.session.viewport.x, 90);
    h.pointer("pointerup", { pointerType: "touch", pointerId: 1 });
    h.pointer("pointerup", { pointerType: "touch", pointerId: 2 });
    assert.equal(h.captures.size, 0);
    assert.equal(h.events.filter(([type]) => type === "press").length, 1);
    h.input.destroy();
});

test("right-button chords preserve primary capture and release fast forward", () => {
    const h = setup();
    h.pointer("pointerdown", { button: 0, buttons: 1 });
    h.pointer("pointermove", { button: 2, buttons: 3 });
    h.pointer("pointermove", { button: 2, buttons: 1 });
    assert.deepEqual(h.events, [
        ["press", 0],
        ["press", 2],
        ["release", 2],
    ]);
    assert.equal(h.captures.has(1), true);
    h.view.dispatchEvent(new Event("blur"));
    assert.equal(h.captures.size, 0);
    assert.deepEqual(h.events.at(-1), ["reset"]);
    h.input.destroy();
});

test("CRT pointer conversion, cursor visibility and listener cleanup stay isolated", () => {
    const h = setup({ sourcePoint: (x, y) => ({ x: x * 0.5, y }) });
    h.pointer("pointerenter", { clientX: 320, clientY: 200 });
    assert.deepEqual(h.session.input.pointer, { x: 80, y: 100 });
    assert.equal(h.canvas.style.cursor, "none");
    h.pointer("pointerleave");
    assert.equal(h.canvas.style.cursor, "default");
    h.pointer("pointerdown", { button: 1, buttons: 4 });
    h.input.destroy();
    h.input.destroy();
    assert.equal(h.canvas.style.cursor, "crosshair");
    assert.equal(h.captures.size, 0);
    h.pointer("wheel", { deltaX: 0, deltaY: 120 });
    assert.equal(h.session.viewport.x, 100, "destroyed input cannot scroll the old level");
});

async function toolSession(t, kind, pointerType = "touch") {
    const data = new ChroniclesResources(
        { assetsURL: new URL("../assets/the-lemmings-chronicles/", import.meta.url) },
        { fetch: fetchChroniclesAsset },
    );
    const h = setup();
    t.after(() => {
        h.input.destroy();
        data.destroy();
    });
    // The first walker has room to build on level 1 and dig on level 2.
    const level = await data.loadLevel(kind === ToolKind.BRICK ? 1 : 2);
    const session = new ChroniclesLevelSession(
        level,
        await data.loadCommon(),
        await data.loadSpriteBanks(level),
    );
    const { input, world, viewport } = session;
    Object.assign(h.session, { input, world, viewport });
    const advance = (count) => {
        for (let i = 0; i < count; i++) session.step();
    };
    advance(60);
    const actor = world.lemmings[0];
    actor.carriedTool = new ChroniclesToolStack(kind);
    input.selectAction(ToolbarAction.USE);
    const x = actor.motion.x + 8 - viewport.x;
    const y = actor.motion.y + 8 - viewport.y;
    const send = (type, dx = 0, dy = 0, pointerId = 1) =>
        h.pointer(type, {
            pointerType,
            pointerId,
            button: type === "pointermove" ? -1 : 0,
            buttons: type === "pointerup" ? 0 : 1,
            clientX: (x + dx) * 2,
            clientY: (y + dy) * 2,
        });
    const directions = () =>
        session.replay
            .snapshot()
            .filter((event) => event.type === ReplayCommand.DIRECTION)
            .map((event) => event.direction);
    return { actor, selection: world.toolSelection, send, advance, directions };
}

test("a mouse drag builds in the release direction even between preview updates", async (t) => {
    const h = await toolSession(t, ToolKind.BRICK, "mouse");
    h.send("pointerdown");
    h.send("pointermove", -30, -30);
    h.advance(2);
    assert.equal(h.selection.preview, ToolDirection.UP_LEFT);
    h.send("pointerup", 30, -30);
    h.advance(8);
    assert.equal(h.actor.state, LemmingState.CONSTRUCTING);
    assert.equal(h.actor.direction, 1);
    assert.deepEqual(h.directions(), [ToolDirection.UP_RIGHT]);
});

test("a quick touch drag waits for the spade and records one confirmation", async (t) => {
    const h = await toolSession(t, ToolKind.SPADE);
    h.send("pointerdown");
    h.send("pointerup", 0, 25);
    h.advance(2);
    assert.deepEqual(h.directions(), []);
    h.advance(12);
    assert.equal(h.actor.state, LemmingState.DIGGING);
    assert.deepEqual(h.directions(), [ToolDirection.DOWN]);
});

test("releasing over the lemming leaves the direction open for a second tap", async (t) => {
    const h = await toolSession(t, ToolKind.BRICK);
    h.send("pointerdown");
    h.send("pointermove", -30, -30);
    h.send("pointerup", 6, 0);
    h.advance(5);
    assert.equal(h.selection.open, true);
    assert.deepEqual(h.directions(), []);
    h.send("pointerdown", 30, -30);
    h.send("pointerup", 30, -30);
    h.advance(8);
    assert.equal(h.actor.state, LemmingState.CONSTRUCTING);
    assert.equal(h.selection.choice, ToolDirection.UP_RIGHT);
});

test("slight movement across the edge of a lemming still counts as a tap", async (t) => {
    const h = await toolSession(t, ToolKind.BRICK);
    h.send("pointerdown", 7, -7);
    h.send("pointerup", 9, -9);
    h.advance(5);
    assert.equal(h.selection.open, true);
    assert.deepEqual(h.directions(), []);
});

test("interrupted or invalid drags never confirm construction", async (t) => {
    for (const end of ["pointercancel", "lostpointercapture", "pan", "invalid"]) {
        const h = await toolSession(t, ToolKind.BRICK);
        h.send("pointerdown");
        h.advance(2);
        h.send("pointermove", 30, -30);
        if (end === "pan") {
            h.send("pointerdown", 50, -30, 2);
            h.send("pointerup", 30, -30);
            h.send("pointerup", 50, -30, 2);
        } else if (end === "invalid") h.send("pointerup", 0, 30);
        else h.send(end);
        h.advance(4);
        assert.equal(h.selection.open, true, end);
        assert.deepEqual(h.directions(), [], end);
    }
});
