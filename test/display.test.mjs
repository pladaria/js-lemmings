import assert from "node:assert/strict";
import { test } from "node:test";

import { ClassicGame } from "../src/engines/classic/game.mjs";
import { CanvasDisplay, canvasDisplaySize } from "../src/platform/display.mjs";

test("display sizes fit menus and gameplay with independent aspect and integer options", () => {
    for (const [width, height, aspectRatio, integerScale, expectedWidth, expectedHeight] of [
        [320, 200, false, true, 1600, 1000],
        [320, 200, false, false, 1728, 1080],
        [320, 200, true, true, 1280, 960],
        [320, 200, true, false, 1440, 1080],
        [640, 350, false, true, 1920, 1050],
        [640, 350, false, false, 1920, 1050],
        [640, 350, true, true, 1280, 960],
        [640, 350, true, false, 1440, 1080],
    ]) {
        const settings = { aspectRatio, integerScale };
        const size = canvasDisplaySize(width, height, 1920, 1080, settings);
        assert.ok(Math.abs(size.width - expectedWidth) < 1e-9);
        assert.ok(Math.abs(size.height - expectedHeight) < 1e-9);
        // Check a HUD/minimap coordinate with the actual horizontal and vertical scales.
        const rect = { ...size, left: (1920 - size.width) / 2, top: (1080 - size.height) / 2 };
        const canvas = { width, height, getBoundingClientRect: () => rect };
        const client = {
            clientX: rect.left + (236.5 * size.width) / width,
            clientY: rect.top + (185.5 * size.height) / height,
        };
        const position = ClassicGame.prototype.pointerPosition.call({ canvas }, client);
        assert.deepEqual(position, { x: 236, y: 185 });
    }
    for (const aspectRatio of [false, true]) {
        for (const integerScale of [false, true]) {
            const settings = { aspectRatio, integerScale };
            const small = canvasDisplaySize(320, 200, 240, 160, settings);
            assert.ok(small.width <= 240 && small.height <= 160);
            const portrait = canvasDisplaySize(320, 200, 640, 900, settings);
            assert.equal(portrait.width, 640);
            assert.equal(portrait.height, aspectRatio ? 480 : 400);
        }
    }
});

test("display controls persist options, handle resizing and isolate keyboard shortcuts", async () => {
    const saved = new Map(
        ["window", "document", "localStorage", "MutationObserver"].map((key) => [
            key,
            globalThis[key],
        ]),
    );
    const displays = [];
    try {
        globalThis.window = new EventTarget();
        globalThis.document = new EventTarget();
        document.fullscreenEnabled = true;
        document.fullscreenElement = null;
        let fullscreenRequests = 0;
        let fullscreenExits = 0;
        document.documentElement = {
            async requestFullscreen() {
                fullscreenRequests++;
                document.fullscreenElement = document.documentElement;
                document.dispatchEvent(new Event("fullscreenchange"));
            },
        };
        document.exitFullscreen = async () => {
            fullscreenExits++;
            document.fullscreenElement = null;
            document.dispatchEvent(new Event("fullscreenchange"));
        };
        const lemmings = { id: "lemmings" };
        const tribes = { id: "lemmings-2" };
        const stored = new Map();
        const shared = JSON.stringify({ aspectRatio: true, integerScale: true, crtEffect: false });
        stored.set("js-lemmings.settings", shared);
        stored.set("lemmings.vga.display.v1", shared);
        globalThis.localStorage = {
            getItem: (key) => stored.get(key),
            setItem: (key, value) => stored.set(key, value),
        };
        globalThis.MutationObserver = class {
            constructor(callback) {
                this.callback = callback;
            }
            observe(target, options) {
                assert.deepEqual(options.attributeFilter, ["width", "height"]);
                this.target = target;
            }
            disconnect() {
                this.disconnected = true;
            }
        };
        const button = Object.assign(new EventTarget(), {
            attributes: {},
            setAttribute(key, value) {
                this.attributes[key] = value;
            },
            focus() {
                this.focused = true;
            },
        });
        const panel = { hidden: true };
        const inputs = ["aspectRatio", "integerScale", "fullscreen", "crtEffect"].map((name) =>
            Object.assign(new EventTarget(), { name }),
        );
        const graphics = Object.assign(new EventTarget(), {
            name: "enhancedGraphics",
            parentElement: {},
        });
        const ratio = Object.assign(new EventTarget(), { parentElement: {} });
        const controls = Object.assign(new EventTarget(), {
            querySelector(selector) {
                if (selector === "[name=gameAspectRatio]") return ratio;
                return selector === "button" ? button : panel;
            },
            querySelectorAll: () => [...inputs, graphics],
            contains: (target) => [controls, button, ...inputs].includes(target),
            setPointerCapture(pointerId) {
                this.captured = pointerId;
            },
        });
        const viewport = { width: 1920, height: 1080 };
        const canvas = {
            width: 640,
            height: 350,
            focus() {
                this.focused = true;
            },
            style: {},
            parentElement: { getBoundingClientRect: () => viewport },
        };
        let resized = 0;
        const display = new CanvasDisplay(canvas, controls, () => resized++);
        displays.push(display);
        display.setCanvas(canvas, lemmings);
        assert.equal(stored.has("js-lemmings.settings.lemmings"), false);
        assert.deepEqual(
            inputs.map((input) => input.checked),
            [false, false, false, true],
        );
        assert.equal(graphics.parentElement.hidden, true);
        assert.equal(ratio.parentElement.hidden, true);
        let selected, aspectRatio;
        display.setGraphicsControl({
            enhancedGraphics: true,
            aspectRatio: "16:9",
            setAspectRatio(value) {
                aspectRatio = value;
            },
            setEnhancedGraphics(value) {
                selected = value;
            },
        });
        assert.equal(graphics.parentElement.hidden, false);
        assert.equal(graphics.checked, true);
        assert.equal(ratio.parentElement.hidden, false);
        assert.equal(ratio.value, "16:9");
        ratio.value = "4:3";
        ratio.dispatchEvent(new Event("change"));
        assert.equal(aspectRatio, "4:3");
        assert.equal(display.settings.aspectRatio, false);
        graphics.checked = false;
        graphics.dispatchEvent(new Event("change"));
        assert.equal(selected, false);
        display.setGraphicsControl(null);
        assert.equal(ratio.parentElement.hidden, true);
        assert.equal(graphics.parentElement.hidden, true);
        assert.equal(inputs[2].disabled, false);
        assert.equal(fullscreenRequests, 0);
        assert.deepEqual(canvas.style, { width: "1920px", height: "1050px" });
        button.dispatchEvent(new Event("click"));
        assert.equal(panel.hidden, false);
        assert.equal(button.attributes["aria-expanded"], "true");
        inputs[1].checked = true;
        inputs[1].dispatchEvent(new Event("change"));
        assert.deepEqual(canvas.style, { width: "1920px", height: "1050px" });
        inputs[0].checked = true;
        inputs[0].dispatchEvent(new Event("change"));
        assert.deepEqual(canvas.style, { width: "1280px", height: "960px" });
        const key = Object.assign(new Event("keydown", { cancelable: true }), { key: "Escape" });
        controls.dispatchEvent(key);
        assert.equal(key.cancelBubble, true);
        assert.equal(key.defaultPrevented, true);
        assert.equal(panel.hidden, true);
        assert.equal(button.focused, true);
        button.dispatchEvent(new Event("click"));
        const outside = Object.assign(new Event("pointerdown", { cancelable: true }), {
            pointerId: 7,
        });
        document.dispatchEvent(outside);
        assert.equal(panel.hidden, true);
        assert.equal(outside.defaultPrevented, true);
        assert.equal(outside.cancelBubble, true);
        assert.equal(controls.captured, 7);
        assert.equal(canvas.focused, true);
        const tap = Object.assign(new Event("click", { cancelable: true }), { detail: 1 });
        document.dispatchEvent(tap);
        assert.equal(tap.defaultPrevented, true);
        assert.equal(tap.cancelBubble, true);
        const next = new Event("pointerdown", { cancelable: true });
        document.dispatchEvent(next);
        assert.equal(next.defaultPrevented, false);
        assert.equal(next.cancelBubble, false);
        assert.equal(controls.captured, 7);

        viewport.width = 800;
        viewport.height = 600;
        window.dispatchEvent(new Event("resize"));
        assert.deepEqual(canvas.style, { width: "640px", height: "480px" });
        canvas.width = 320;
        canvas.height = 200;
        display.observer.callback();
        assert.deepEqual(canvas.style, { width: "640px", height: "480px" });
        assert.equal(resized, 6);
        inputs[2].checked = true;
        inputs[2].dispatchEvent(new Event("change"));
        await new Promise(setImmediate);
        assert.equal(fullscreenRequests, 1);
        assert.equal(document.fullscreenElement, document.documentElement);
        assert.equal(inputs[2].checked, true);
        assert.equal(resized, 7);
        inputs[2].checked = false;
        inputs[2].dispatchEvent(new Event("change"));
        await new Promise(setImmediate);
        assert.equal(fullscreenExits, 1);
        assert.equal(document.fullscreenElement, null);
        assert.equal(inputs[2].checked, false);
        await display.setFullscreen(true);
        // Escape and browser UI exits emit fullscreenchange without clicking the checkbox.
        document.fullscreenElement = null;
        document.dispatchEvent(new Event("fullscreenchange"));
        assert.equal(inputs[2].checked, false);
        assert.deepEqual(JSON.parse(stored.get("js-lemmings.settings.lemmings")), {
            aspectRatio: true,
            integerScale: true,
            crtEffect: true,
        });
        const warn = console.warn;
        const warnings = [];
        console.warn = (...args) => warnings.push(args);
        try {
            document.documentElement.requestFullscreen = async () => {
                throw new Error("Fullscreen denied");
            };
            inputs[2].checked = true;
            await display.setFullscreen(true);
            assert.equal(inputs[2].checked, false);
            assert.equal(warnings.length, 1);
        } finally {
            console.warn = warn;
        }
        display.destroy();
        let crt;
        const restored = new CanvasDisplay(canvas, controls, undefined, {
            setEnabled(enabled) {
                crt = enabled;
            },
            resize() {},
        });
        displays.push(restored);
        restored.setCanvas(canvas, lemmings);
        assert.deepEqual(restored.settings, {
            aspectRatio: true,
            integerScale: true,
            crtEffect: true,
        });
        assert.equal(fullscreenRequests, 2);
        restored.setCanvas(canvas, tribes);
        assert.deepEqual(
            inputs.map((input) => input.checked),
            [false, false, false, true],
        );
        assert.deepEqual(canvas.style, { width: "800px", height: "500px" });
        inputs[3].checked = false;
        inputs[3].dispatchEvent(new Event("change"));
        assert.equal(crt, false);
        assert.deepEqual(JSON.parse(stored.get("js-lemmings.settings.lemmings-2")), {
            aspectRatio: false,
            integerScale: false,
            crtEffect: false,
        });
        restored.setCanvas(canvas, lemmings);
        assert.equal(crt, true);
        assert.deepEqual(
            inputs.map((input) => input.checked),
            [true, true, false, true],
        );
        assert.deepEqual(canvas.style, { width: "640px", height: "480px" });
        restored.setCanvas(canvas, tribes);
        assert.equal(crt, false);
        assert.equal(stored.get("js-lemmings.settings"), shared);
        stored.set("js-lemmings.settings.lemmings-2", "invalid json");
        restored.setCanvas(canvas, tribes);
        assert.deepEqual(restored.settings, {
            aspectRatio: false,
            integerScale: false,
            crtEffect: true,
        });
        restored.destroy();
        globalThis.localStorage = {
            getItem() {
                throw new Error("denied");
            },
            setItem() {
                throw new Error("denied");
            },
        };
        document.fullscreenEnabled = false;
        const blocked = new CanvasDisplay(canvas, controls);
        displays.push(blocked);
        blocked.setCanvas(canvas, lemmings);
        assert.equal(inputs[2].disabled, true);
        inputs[0].checked = false;
        assert.doesNotThrow(() => inputs[0].dispatchEvent(new Event("change")));
        assert.equal(blocked.settings.aspectRatio, false);
    } finally {
        for (const display of displays) display.destroy();
        for (const [key, value] of saved) {
            if (value === undefined) delete globalThis[key];
            else globalThis[key] = value;
        }
    }
});
