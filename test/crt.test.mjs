import assert from "node:assert/strict";
import { test } from "node:test";

import { ClassicGame } from "../src/engines/classic/game.mjs";
import { CrtEffect } from "../src/graphics/crt-effect.mjs";
import { Renderer } from "../src/engines/classic/graphics/renderer.mjs";
import { Surface } from "../src/graphics/surface.mjs";
import { serenitySourcePoint } from "../src/graphics/shaders/serenity-preset.mjs";

test("CRT input mapping follows the curved image and falls back when disabled", () => {
    const canvas = {
        width: 320,
        height: 200,
        style: {},
        getBoundingClientRect: () => ({ left: 10, top: 20, width: 640, height: 480 }),
    };
    const effect = new CrtEffect(canvas);
    effect.gl = {};
    effect.enabled = true;
    const app = { canvas, effect };
    const client = { clientX: 10 + 640 * 0.9, clientY: 20 + 480 * 0.9 };
    assert.deepEqual(ClassicGame.prototype.pointerPosition.call(app, client), { x: 291, y: 182 });
    assert.deepEqual(effect.sourcePoint(-0.2, 0.5), { x: -0.2, y: 0.5 });
    effect.lost = true;
    assert.deepEqual(ClassicGame.prototype.pointerPosition.call(app, client), { x: 288, y: 180 });
    effect.lost = false;
    effect.setEnabled(false);
    assert.equal(canvas.style.opacity, "");
    assert.deepEqual(effect.sourcePoint(0.9, 0.9), { x: 0.9, y: 0.9 });
});

test("CRT radial curvature matches the source coordinates used for input", () => {
    const point = serenitySourcePoint(0.25, 0.25);
    assert.ok(Math.abs(point.x - 0.24734375) < 1e-12);
    assert.ok(Math.abs(point.y - 0.24734375) < 1e-12);
    assert.deepEqual(serenitySourcePoint(0.5, 0.5), { x: 0.5, y: 0.5 });
    const effect = new CrtEffect({ style: {} });
    effect.enabled = true;
    effect.gl = {};
    assert.deepEqual(effect.sourcePoint(0.25, 0.25), point);
});

test("scanline count follows native vertical resolution across screen changes", () => {
    const counts = [];
    const effect = Object.assign(new CrtEffect({ width: 320, height: 200 }), {
        enabled: true,
        resize() {},
        scanlineCount: "scanlineCount",
        gl: {
            uniform1f: (location, count) => counts.push({ location, count }),
            texImage2D() {},
            texSubImage2D() {},
            drawArrays() {},
        },
    });
    effect.present();
    effect.canvas.width = 640;
    effect.canvas.height = 350;
    effect.present();
    effect.present();
    assert.deepEqual(
        counts,
        [200, 350, 350].map((count) => ({ location: "scanlineCount", count })),
    );
});

test("postprocessing receives the frame after its software cursor has been drawn", () => {
    const previous = globalThis.ImageData;
    globalThis.ImageData = class {};
    try {
        const order = [];
        const renderer = {
            surface: new Surface(20, 20),
            context: { putImageData: () => order.push("frame") },
            menuPointer: () => ({ x: 5, y: 5 }),
            drawMenuCursor: () => order.push("cursor"),
            afterPresent: () => order.push("crt"),
        };
        Renderer.prototype.present.call(renderer);
        assert.deepEqual(order, ["frame", "cursor", "crt"]);
    } finally {
        if (previous === undefined) delete globalThis.ImageData;
        else globalThis.ImageData = previous;
    }
});
