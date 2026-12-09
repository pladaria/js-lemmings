import assert from "node:assert/strict";
import test from "node:test";
import { WheelScroll } from "../src/platform/wheel-scroll.mjs";

function setup() {
    const view = { x: 100, y: 80 };
    const bounds = { left: 0, right: 1000, top: 0, bottom: 500 };
    const scroll = new WheelScroll(
        { width: 320, height: 200, getBoundingClientRect: () => ({ width: 640, height: 400 }) },
        {
            getView: () => ({ ...view }),
            setView: ({ x, y }) => {
                view.x = Math.max(bounds.left, Math.min(bounds.right, Math.round(x)));
                view.y = Math.max(bounds.top, Math.min(bounds.bottom, Math.round(y)));
            },
            limits: () => bounds,
        },
    );
    const wheel = (deltaX, deltaY, deltaMode = 0) => scroll.scroll({ deltaX, deltaY, deltaMode });
    return { view, bounds, scroll, wheel };
}

test("only integer vertical deltas above 100 with no horizontal component use mouse steps", () => {
    for (const [deltaX, deltaY, expected] of [
        [0, 120, { x: 132, y: 80 }],
        [0, -120, { x: 68, y: 80 }],
        [0, 101, { x: 132, y: 80 }],
        [0, -101, { x: 68, y: 80 }],
        [0, 100, { x: 100, y: 118 }],
        [0, -100, { x: 100, y: 43 }],
        [0, 101.5, { x: 100, y: 118 }],
        [0, -101.5, { x: 100, y: 42 }],
        [2, 120, { x: 101, y: 125 }],
        [16, 0, { x: 106, y: 80 }],
    ]) {
        const { view, wheel } = setup();
        wheel(deltaX, deltaY);
        assert.deepEqual(view, expected, `Wheel deltas (${deltaX}, ${deltaY})`);
    }
});

test("trackpad scrolling preserves fractions, rebases external movement and clamps without overshoot", () => {
    const { view, wheel } = setup();
    for (let event = 0; event < 16; event++) wheel(0.5, 0.5);
    assert.deepEqual(view, { x: 103, y: 83 });
    view.x = 200;
    view.y = 120;
    wheel(8, 8);
    assert.deepEqual(view, { x: 203, y: 123 });
    wheel(8000, 8000);
    assert.deepEqual(view, { x: 1000, y: 500 });
    wheel(-8, -8);
    assert.deepEqual(view, { x: 997, y: 497 });
    wheel(-8000, -8000);
    assert.deepEqual(view, { x: 0, y: 0 });
    wheel(8, 8);
    assert.deepEqual(view, { x: 3, y: 3 });
});

test("trackpad deltas use line/page units and the displayed canvas scale", () => {
    const { view, wheel } = setup();
    wheel(1, 1, 1);
    assert.deepEqual(view, { x: 106, y: 86 });
    wheel(1, 1, 2);
    assert.deepEqual(view, { x: 346, y: 236 });
});

test("reset clears pending trackpad fractions and mouse scrolling uses vertical-only maps", () => {
    const { view, bounds, scroll, wheel } = setup();
    wheel(1, 1);
    scroll.reset();
    wheel(1, 1);
    assert.deepEqual(view, { x: 100, y: 80 });
    bounds.left = bounds.right = 100;
    wheel(0, 120);
    assert.deepEqual(view, { x: 100, y: 112 });
    wheel(0, -120);
    assert.deepEqual(view, { x: 100, y: 80 });
});
