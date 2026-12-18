import assert from "node:assert/strict";
import { test } from "node:test";
import { TribesMapDrag } from "../src/engines/tribes/input/map-drag.mjs";

function setup() {
    const captured = new Set(),
        view = { x: 400, y: 120 };
    const canvas = {
        setPointerCapture: (id) => captured.add(id),
        hasPointerCapture: (id) => captured.has(id),
        releasePointerCapture: (id) => captured.delete(id),
    };
    const controller = new TribesMapDrag(canvas, {
        enabled: () => true,
        position: (event) => ({ x: event.clientX / 2, y: event.clientY / 2 }),
        getView: () => view,
        setView: (next) => Object.assign(view, { x: Math.round(next.x), y: Math.round(next.y) }),
        limits: () => ({ left: 0, right: 1000, top: 0, bottom: 500 }),
    });
    const event = (type, x, y, options = {}) => ({
        type,
        clientX: x * 2,
        clientY: y * 2,
        pointerId: 1,
        pointerType: "mouse",
        button: 1,
        buttons: type === "pointerup" ? 0 : 4,
        preventDefault() {},
        ...options,
    });
    return { controller, captured, view, event };
}

test("middle drag pans both axes at individual-pixel precision on a scaled canvas", () => {
    const { controller, view, event, captured } = setup();
    assert.equal(controller.start(event("pointerdown", 160, 80)), true);
    for (let x = 159.75; x >= 152; x -= 0.25) controller.move(event("pointermove", x, 80));
    assert.deepEqual(view, { x: 408, y: 120 });
    controller.move(event("pointermove", 151, 81));
    assert.deepEqual(view, { x: 409, y: 119 });
    controller.end(event("pointerup", 151, 81));
    assert.equal(controller.active, false);
    assert.equal(captured.size, 0);
});

test("panning clamps both axes without accumulating invisible movement past an edge", () => {
    const { controller, view, event } = setup();
    controller.start(event("pointerdown", 160, 80));
    controller.move(event("pointermove", 10000, 10000));
    assert.deepEqual(view, { x: 0, y: 0 });
    controller.move(event("pointermove", 9999, 9999));
    assert.deepEqual(view, { x: 1, y: 1 });
    controller.move(event("pointermove", -10000, -10000));
    assert.deepEqual(view, { x: 1000, y: 500 });
    controller.move(event("pointermove", -9999, -9999));
    assert.deepEqual(view, { x: 999, y: 499 });
});

test("two touches pan by their centroid and one remaining finger cannot resume actions", () => {
    const { controller, view, event, captured } = setup();
    const touch = (id) => ({ pointerType: "touch", pointerId: id, button: 0, buttons: 1 });
    controller.canPan = () => false; // The first finger is assigning a skill.
    controller.start(event("pointerdown", 100, 60, touch(1)));
    controller.move(event("pointermove", 110, 70, touch(1)));
    assert.equal(controller.panning, false);
    assert.deepEqual(view, { x: 400, y: 120 });
    controller.start(event("pointerdown", 200, 80, touch(2)));
    assert.equal(controller.panning, true);
    controller.move(event("pointermove", 142, 86, touch(1)));
    controller.move(event("pointermove", 232, 96, touch(2)));
    assert.deepEqual(view, { x: 368, y: 104 });
    controller.end(event("pointerup", 142, 86, touch(1)));
    controller.move(event("pointermove", 250, 110, touch(2)));
    assert.deepEqual(view, { x: 368, y: 104 });
    assert.equal(controller.panning, true);
    controller.end(event("pointerup", 250, 110, touch(2)));
    assert.equal(controller.active, false);
    assert.equal(controller.panning, false);
    assert.equal(captured.size, 0);
});

test("adding/removing fingers rebases the centroid without jumps, including a finger on the panel", () => {
    const { controller, view, event } = setup();
    const touch = (id) => ({ pointerType: "touch", pointerId: id });
    assert.equal(controller.start(event("pointerdown", 150, 180, touch(1))), false);
    controller.start(event("pointerdown", 100, 60, touch(1)));
    controller.start(event("pointerdown", 150, 180, touch(2)));
    controller.start(event("pointerdown", 200, 90, touch(3)));
    assert.deepEqual(view, { x: 400, y: 120 });
    for (const [id, x, y] of [
        [1, 130, 75],
        [2, 180, 195],
        [3, 230, 105],
    ])
        controller.move(event("pointermove", x, y, touch(id)));
    assert.deepEqual(view, { x: 370, y: 105 });
    controller.end(event("pointerup", 230, 105, touch(3)));
    controller.move(event("pointermove", 146, 83, touch(1)));
    controller.move(event("pointermove", 196, 203, touch(2)));
    assert.deepEqual(view, { x: 354, y: 97 });
});

test("cancellation, disabled gameplay and missing middle-button state release capture", () => {
    for (const reason of ["cancel", "disabled", "lost-button", "lost-capture"]) {
        const { controller, captured, event } = setup();
        controller.start(event("pointerdown", 160, 80));
        if (reason === "cancel") controller.cancel();
        else if (reason === "disabled") {
            controller.enabled = () => false;
            controller.move(event("pointermove", 150, 80));
        } else if (reason === "lost-button")
            controller.move(event("pointermove", 150, 80, { buttons: 0 }));
        else controller.end(event("lostpointercapture", 150, 80));
        assert.equal(controller.active, false, reason);
        assert.equal(captured.size, 0, reason);
    }
});
