import assert from "node:assert/strict";
import test from "node:test";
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
