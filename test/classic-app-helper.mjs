import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import { ClassicGame } from "../src/engines/classic/game.mjs";

/** Run an edition's real screen/input lifecycle with filesystem assets and a minimal canvas. */
export async function withClassicApp(definition, check, { skipGreeting = true } = {}) {
    const names = [
        "window",
        "document",
        "localStorage",
        "ImageData",
        "requestAnimationFrame",
        "cancelAnimationFrame",
    ];
    const previous = new Map(names.map((name) => [name, globalThis[name]]));
    let app;
    try {
        globalThis.window = new EventTarget();
        globalThis.document = Object.assign(new EventTarget(), { hidden: false });
        const storage = new Map();
        globalThis.localStorage = {
            getItem: (key) => storage.get(key),
            setItem: (key, value) => storage.set(key, value),
        };
        globalThis.ImageData = class {
            constructor(data, width, height) {
                Object.assign(this, { data, width, height });
            }
        };
        globalThis.requestAnimationFrame = () => 1;
        globalThis.cancelAnimationFrame = () => {};
        const captured = new Set();
        const canvas = Object.assign(new EventTarget(), {
            width: 640,
            height: 350,
            style: {},
            focus() {},
            getContext: () => ({ putImageData() {} }),
            getBoundingClientRect: () => ({
                left: 0,
                top: 0,
                width: canvas.width,
                height: canvas.height,
            }),
            setPointerCapture: (id) => captured.add(id),
            hasPointerCapture: (id) => captured.has(id),
            releasePointerCapture: (id) => captured.delete(id),
        });
        let presentations = 0;
        const effect = { sourcePoint: (x, y) => ({ x, y }), present: () => presentations++ };
        app = new ClassicGame(canvas, { definition, effect });
        app.repository.read = async (name) =>
            new Uint8Array(await readFile(new URL(name, definition.assetsURL)));
        let now = 0;
        const settle = () => {
            for (let i = 0; i < 10 && app.fade.active; i++) {
                app.frame(now);
                now += 500;
            }
            assert.equal(app.fade.active, false);
        };
        const pointer = (type, x, y, options = {}) =>
            canvas.dispatchEvent(
                Object.assign(new Event(type, { cancelable: true }), {
                    pointerId: 1,
                    clientX: x,
                    clientY: y,
                    button: 0,
                    buttons: type === "pointerup" ? 0 : 1,
                    ...options,
                }),
            );
        await app.start();
        settle();
        if (skipGreeting && app.screen === "greeting") {
            app.onKey({ key: "Enter", code: "Enter", preventDefault() {} });
            settle();
        }
        await check({ app, canvas, storage, settle, pointer, presentations: () => presentations });
    } finally {
        app?.destroy();
        for (const [name, value] of previous)
            if (value === undefined) delete globalThis[name];
            else globalThis[name] = value;
    }
}
