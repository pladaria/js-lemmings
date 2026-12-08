import assert from "node:assert/strict";
import { test } from "node:test";

import { ClassicGame } from "../src/engines/classic/game.mjs";
import { GAMES } from "../src/catalog.mjs";

import { definition, repository } from "./helpers.mjs";

test("Escape and the title's exit sign request edition selection in classic editions", async () => {
    for (const edition of GAMES.filter((entry) => entry.supported && entry.engine === "classic")) {
        let exits = 0;
        const game = new ClassicGame(
            { width: 640, height: 350, style: {} },
            { definition: await edition.load(), onExit: () => exits++ },
        );
        game.screen = "menu";
        game.onKey({ key: "Escape", code: "Escape", shiftKey: false });
        assert.equal(exits, 1, edition.id);
        assert.equal(game.screen, "menu");
        game.pointer = { x: 200, y: 210 };
        game.click(0);
        assert.equal(exits, 2, edition.id);
    }
});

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
        const app = new ClassicGame(canvas, { definition });
        assert.equal(app.audio.musicVolume, 0.5);
        assert.equal(app.audio.effectsVolume, 1);
        const customAudio = new ClassicGame(canvas, {
            definition,
            musicVolume: 0.4,
            effectsVolume: 0.8,
        });
        assert.equal(customAudio.audio.musicVolume, 0.4);
        assert.equal(customAudio.audio.effectsVolume, 0.8);
        for (const name of ["musicVolume", "effectsVolume"]) {
            for (const value of [-0.1, 1.1, NaN, Infinity]) {
                assert.throws(
                    () => new ClassicGame(canvas, { definition, [name]: value }),
                    RangeError,
                );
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
        assert.equal(JSON.parse(storage.get("js-lemmings.progress.lemmings")).level, 1);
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
        const stopped = new ClassicGame(canvas, { definition });
        let resumeLoad;
        const delayed = new Promise((resolve) => (resumeLoad = resolve));
        stopped.repository.read = async (name) => {
            await delayed;
            return repository.read(name);
        };
        const pending = stopped.start();
        stopped.destroy();
        resumeLoad();
        await pending;
        assert.equal(stopped.renderer, undefined);
        assert.equal(stopped.listeners.length, 0);
        assert.equal(stopped.frameId, undefined);
    } finally {
        for (const [k, v] of Object.entries(old))
            if (v === undefined) delete globalThis[k];
            else globalThis[k] = v;
    }
});
