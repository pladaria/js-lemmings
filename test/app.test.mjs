import assert from "node:assert/strict";
import { test } from "node:test";

import { LemmingsApp } from "../src/app.mjs";

import { repository } from "./helpers.mjs";

test("canvas screens connect gameplay, codes and persistence", async () => {
    const old = Object.fromEntries(
        [
            "window",
            "document",
            "ImageData",
            "requestAnimationFrame",
            "cancelAnimationFrame",
            "localStorage",
        ].map((k) => [k, globalThis[k]]),
    );
    try {
        globalThis.window = new EventTarget();
        globalThis.document = Object.assign(new EventTarget(), { hidden: false });
        globalThis.ImageData = class {
            constructor(data, width, height) {
                this.data = data;
                this.width = width;
                this.height = height;
            }
        };
        globalThis.requestAnimationFrame = () => 1;
        globalThis.cancelAnimationFrame = () => {};
        const storage = new Map();
        globalThis.localStorage = {
            getItem: (k) => storage.get(k),
            setItem: (k, v) => storage.set(k, v),
        };
        const canvas = Object.assign(new EventTarget(), {
            width: 640,
            height: 350,
            style: {},
            focus() {},
            getContext() {
                return {
                    putImageData(image) {
                        canvas.image = image;
                    },
                };
            },
            getBoundingClientRect() {
                return { left: 0, top: 0, width: 640, height: 350 };
            },
        });
        const app = new LemmingsApp(canvas, { textContent: "" });
        app.repository.read = repository.read;
        await app.start();
        app.frame(0);
        assert.equal(app.screen, "menu");
        assert.equal(canvas.image.width, 640);
        app.pointer = { x: 330, y: 210 };
        app.click(0);
        assert.equal(app.screen, "input");
        app.setInput("Mouse");
        app.pointer = { x: 200, y: 140 };
        app.click(0);
        assert.equal(app.screen, "code");
        app.code = "AAAAAAAAAA";
        app.enterCode();
        assert.equal(app.codeError, true);
        await app.preview(0);
        app.frame(10);
        assert.equal(app.screen, "preview");
        assert.equal(app.audio.track, null);
        app.click(0);
        assert.equal(app.screen, "game");
        assert.equal(app.audio.track, 6);
        app.frame(20);
        assert.equal(canvas.image.width, 320);
        for (let i = 0; i < 70; i++) app.tick();
        assert.ok(app.game.assign(app.game.entities()[0], 7));
        for (let i = 0; i < 2000 && app.screen === "game"; i++) app.tick();
        assert.equal(app.screen, "results");
        assert.equal(app.game.saved, 10);
        assert.equal(app.levelIndex, 1);
        app.frame(30);
        assert.equal(canvas.image.width, 640);
        assert.equal(JSON.parse(storage.get("lemmings.vga.progress.v1")).level, 1);
        await app.preview(1);
        assert.equal(app.audio.track, null);
        app.click(0);
        assert.equal(app.audio.track, 7);
        app.finish();
        await app.preview(1);
        app.click(0);
        // The DOS selector returns to the first ordinary tune after a failed attempt.
        assert.equal(app.audio.track, 6);
        await app.preview(21);
        assert.equal(app.game.level.special, 4);
        app.click(0);
        assert.equal(app.audio.track, 2);
        app.setScreen("menu");
        assert.equal(app.audio.track, null);
        app.destroy();
    } finally {
        for (const [k, v] of Object.entries(old))
            if (v === undefined) delete globalThis[k];
            else globalThis[k] = v;
    }
});
