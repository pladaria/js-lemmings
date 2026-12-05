import assert from "node:assert/strict";
import { test } from "node:test";

import { LemmingsApp } from "../src/app.mjs";

import { createGame, repository } from "./helpers.mjs";

async function withApp(check) {
    const saved = new Map(
        ["window", "document", "requestAnimationFrame", "cancelAnimationFrame", "localStorage"].map(
            (key) => [key, globalThis[key]],
        ),
    );
    let app;
    try {
        globalThis.window = new EventTarget();
        globalThis.document = Object.assign(new EventTarget(), { hidden: false });
        globalThis.requestAnimationFrame = () => 1;
        globalThis.cancelAnimationFrame = () => {};
        globalThis.localStorage = { getItem: () => null, setItem: () => {} };
        const captured = new Set();
        const rect = { left: 30, top: 40, width: 960, height: 720 };
        const canvas = Object.assign(new EventTarget(), {
            width: 640,
            height: 350,
            style: {},
            focus() {},
            getContext: () => ({}),
            getBoundingClientRect: () => rect,
            setPointerCapture: (id) => captured.add(id),
            hasPointerCapture: (id) => captured.has(id),
            releasePointerCapture(id) {
                captured.delete(id);
                canvas.dispatchEvent(
                    Object.assign(new Event("lostpointercapture"), { pointerId: id }),
                );
            },
        });
        app = new LemmingsApp(canvas, { textContent: "" });
        app.repository.read = repository.read;
        await app.start();
        app.fade.cancel();
        app.game = await createGame(0);
        app.enterScreen("game");
        app.renderer.begin(320, 200);
        app.game.view = 400;
        function pointer(type, x, y = 185, options = {}) {
            canvas.dispatchEvent(
                Object.assign(new Event(type, { cancelable: true }), {
                    pointerId: 7,
                    button: 0,
                    buttons: type === "pointerdown" || type === "pointermove" ? 1 : 0,
                    clientX: rect.left + ((x + 0.5) * rect.width) / canvas.width,
                    clientY: rect.top + ((y + 0.5) * rect.height) / canvas.height,
                    shiftKey: false,
                    ...options,
                }),
            );
        }
        await check({ app, canvas, captured, pointer });
    } finally {
        app?.destroy();
        for (const [key, value] of saved)
            if (value === undefined) delete globalThis[key];
            else globalThis[key] = value;
    }
}

test("dragging the minimap rectangle keeps the grab offset on a scaled canvas", async () => {
    await withApp(({ app, captured, pointer }) => {
        const skills = app.game.skills.slice();
        const selected = app.game.selectedSkill;
        // The viewport starts at minimap column 232; grab four columns from its left edge.
        pointer("pointerdown", 236);
        assert.ok(captured.has(7));
        assert.equal(app.game.view, 400);
        pointer("pointermove", 246);
        assert.equal(app.game.view, 552);
        pointer("pointerup", 246);
        assert.equal(app.minimapDrag, null);
        assert.equal(captured.size, 0);
        pointer("pointermove", 270, 185, { buttons: 0 });
        assert.equal(app.game.view, 552);
        assert.deepEqual(app.game.skills, skills);
        assert.equal(app.game.selectedSkill, selected);
    });
});

test("the right edge of the wider minimap rectangle can be grabbed without recentering", async () => {
    await withApp(({ app, captured, pointer }) => {
        // At camera 400 the 24-pixel rectangle spans columns 232 through 255.
        pointer("pointerdown", 255);
        assert.equal(app.game.view, 400);
        assert.ok(captured.has(7));
        pointer("pointermove", 265);
        assert.equal(app.game.view, 552);
        pointer("pointermove", 311);
        assert.equal(app.game.view, 1280);
        pointer("pointerup", 311);
        assert.equal(app.minimapDrag, null);
    });
});

test("grabbing either minimap endpoint preserves its camera limit and can return exactly", async () => {
    await withApp(({ app, pointer }) => {
        app.game.view = 16;
        pointer("pointerdown", 208);
        pointer("pointermove", 208);
        assert.equal(app.game.view, 16);
        pointer("pointermove", 209);
        assert.equal(app.game.view, 32);
        pointer("pointermove", 208);
        assert.equal(app.game.view, 16);
        pointer("pointerup", 208);

        app.game.view = 1280;
        pointer("pointerdown", 311);
        pointer("pointermove", 311);
        assert.equal(app.game.view, 1280);
        pointer("pointermove", 310);
        assert.equal(app.game.view, 1264);
        pointer("pointermove", 311);
        assert.equal(app.game.view, 1280);
        pointer("pointerup", 311);
    });
});

test("clicking elsewhere on the minimap centers the view and can drag beyond the canvas", async () => {
    await withApp(({ app, captured, pointer }) => {
        app.game.paused = true;
        pointer("pointerdown", 280);
        assert.equal(app.game.view, 960);
        pointer("pointermove", 360, 220);
        assert.equal(app.game.view, 1280);
        assert.ok(captured.has(7));
        pointer("pointermove", -20, -20);
        assert.equal(app.game.view, 16);
        pointer("pointerup", -20, -20);
        assert.equal(captured.size, 0);
        pointer("pointermove", 300, 185, { buttons: 0 });
        assert.equal(app.game.view, 16);
        assert.equal(app.game.paused, true);
    });
});

test("minimap dragging ignores other pointers and releases a missing mouse button", async () => {
    await withApp(({ app, captured, pointer }) => {
        pointer("pointerdown", 236);
        pointer("pointerdown", 280, 185, { pointerId: 8 });
        pointer("pointermove", 280, 185, { pointerId: 8 });
        pointer("pointerup", 280, 185, { pointerId: 8 });
        assert.equal(app.game.view, 400);
        assert.ok(captured.has(7));
        pointer("pointermove", 246);
        assert.equal(app.game.view, 552);
        pointer("pointermove", 280, 185, { buttons: 0 });
        assert.equal(app.game.view, 552);
        assert.equal(app.minimapDrag, null);
        assert.equal(captured.size, 0);
    });
});

test("cancellation, focus loss and screen changes stop minimap dragging", async () => {
    for (const cancel of [
        ({ pointer }) => pointer("pointercancel", 236),
        ({ canvas, captured }) => {
            captured.clear();
            canvas.dispatchEvent(Object.assign(new Event("lostpointercapture"), { pointerId: 7 }));
        },
        () => window.dispatchEvent(new Event("blur")),
        () => {
            document.hidden = true;
            document.dispatchEvent(new Event("visibilitychange"));
        },
        ({ app }) => app.setScreen("menu"),
    ]) {
        await withApp((context) => {
            const { app, captured, pointer } = context;
            pointer("pointerdown", 236);
            assert.ok(captured.has(7));
            cancel(context);
            assert.equal(app.minimapDrag, null);
            assert.equal(captured.size, 0);
            pointer("pointermove", 280, 185, { buttons: 0 });
            assert.equal(app.game.view, 400);
        });
    }
});

test("right clicks and fades do not start drags or interfere with the skill toolbar", async () => {
    await withApp(({ app, captured, pointer }) => {
        pointer("pointerdown", 280, 185, { button: 2, buttons: 2 });
        assert.equal(app.game.view, 400);
        assert.equal(captured.size, 0);
        app.fade.start("out", 60);
        pointer("pointerdown", 280);
        assert.equal(app.game.view, 400);
        assert.equal(captured.size, 0);
        app.fade.cancel();
        pointer("pointerdown", 50);
        assert.equal(app.game.selectedSkill, 1);
        assert.equal(captured.size, 0);
        // Moving onto the minimap after pressing elsewhere must not begin a drag.
        pointer("pointermove", 280);
        assert.equal(app.game.view, 400);
    });
});
