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
                const scale = Math.min(640 / canvas.width, 350 / canvas.height);
                const width = canvas.width * scale;
                const height = canvas.height * scale;
                return { left: (640 - width) / 2, top: (350 - height) / 2, width, height };
            },
        });
        const app = new LemmingsApp(canvas);
        assert.equal(app.audio.musicVolume, 0.5);
        assert.equal(app.audio.effectsVolume, 1);
        const customAudio = new LemmingsApp(canvas, {
            musicVolume: 0.4,
            effectsVolume: 0.8,
        });
        assert.equal(customAudio.audio.musicVolume, 0.4);
        assert.equal(customAudio.audio.effectsVolume, 0.8);
        for (const name of ["musicVolume", "effectsVolume"]) {
            for (const value of [-0.1, 1.1, NaN, Infinity]) {
                assert.throws(() => new LemmingsApp(canvas, { [name]: value }), RangeError);
            }
        }
        app.repository.read = repository.read;
        let now = 0;
        const settle = () => {
            for (let i = 0; app.fade.active && i < 5; i++) {
                app.frame(now);
                now += 500;
            }
            assert.equal(app.fade.active, false);
        };
        await app.start();
        settle();
        assert.equal(app.screen, "menu");
        assert.equal(canvas.image.width, 640);
        canvas.dispatchEvent(
            Object.assign(new Event("pointerenter"), { clientX: 320, clientY: 175 }),
        );
        assert.deepEqual(app.renderer.menuPointer(), { x: 320, y: 175 });
        assert.equal(canvas.style.cursor, "none");
        // The stationary mouse is remapped when switching between menu and game resolutions.
        canvas.width = 320;
        canvas.height = 200;
        assert.deepEqual(app.renderer.menuPointer(), { x: 160, y: 100 });
        // The centered canvas leaves black bars where the browser cursor remains visible.
        app.movePointer({ clientX: 20, clientY: 175 });
        assert.equal(canvas.style.cursor, "default");
        app.movePointer({ clientX: 320, clientY: 175 });
        assert.equal(canvas.style.cursor, "none");
        canvas.width = 640;
        canvas.height = 350;
        canvas.dispatchEvent(new Event("pointerleave"));
        assert.equal(app.renderer.menuPointer(), null);
        assert.equal(canvas.style.cursor, "default");
        app.pointer = { x: 330, y: 210 };
        app.click(0);
        settle();
        assert.equal(app.screen, "input");
        app.setInput("Mouse");
        settle();
        app.pointer = { x: 200, y: 140 };
        app.click(0);
        settle();
        assert.equal(app.screen, "code");
        app.code = "AAAAAAAAAA";
        app.enterCode();
        assert.equal(app.codeError, true);
        await app.preview(0);
        settle();
        assert.equal(app.screen, "preview");
        assert.equal(app.audio.track, null);
        app.click(0);
        app.tick();
        assert.equal(app.game.tickCount, 0);
        settle();
        assert.equal(app.screen, "game");
        app.movePointer({ clientX: 320, clientY: 175 });
        assert.equal(app.renderer.menuPointer(), null);
        window.dispatchEvent(new Event("blur"));
        assert.equal(app.pointerClient, null);
        assert.equal(app.audio.track, 6);
        assert.equal(app.game.tickCount, 0);
        assert.equal(canvas.image.width, 320);
        for (let i = 0; i < 70; i++) app.tick();
        assert.ok(app.game.assign(app.game.entities()[0], 7));
        for (let i = 0; i < 2000 && !app.game.ended; i++) app.tick();
        settle();
        assert.equal(app.screen, "results");
        assert.equal(app.game.saved, 10);
        assert.equal(app.levelIndex, 1);
        assert.equal(canvas.image.width, 640);
        assert.equal(JSON.parse(storage.get("lemmings.vga.progress.v1")).level, 1);
        await app.preview(1);
        settle();
        assert.equal(app.audio.track, null);
        app.click(0);
        settle();
        assert.equal(app.audio.track, 7);
        app.finish();
        settle();
        await app.preview(1);
        settle();
        app.click(0);
        settle();
        // The DOS selector returns to the first ordinary tune after a failed attempt.
        assert.equal(app.audio.track, 6);
        await app.preview(21);
        settle();
        assert.equal(app.game.level.special, 4);
        app.click(0);
        assert.equal(app.fade.maximum, 60);
        settle();
        assert.equal(app.audio.track, 2);
        app.setScreen("menu");
        settle();
        assert.equal(app.audio.track, null);
        app.destroy();
    } finally {
        for (const [k, v] of Object.entries(old))
            if (v === undefined) delete globalThis[k];
            else globalThis[k] = v;
    }
});
