import assert from "node:assert/strict";
import { test } from "node:test";

import { ClassicGame } from "../src/engines/classic/game.mjs";

import { definition, createGame, repository } from "./helpers.mjs";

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
            getBoundingClientRect() {
                const scale = Math.min(rect.width / canvas.width, rect.height / canvas.height);
                const width = canvas.width * scale;
                const height = canvas.height * scale;
                return {
                    left: rect.left + (rect.width - width) / 2,
                    top: rect.top + (rect.height - height) / 2,
                    width,
                    height,
                };
            },
            setPointerCapture: (id) => captured.add(id),
            hasPointerCapture: (id) => captured.has(id),
            releasePointerCapture(id) {
                captured.delete(id);
                canvas.dispatchEvent(
                    Object.assign(new Event("lostpointercapture"), { pointerId: id }),
                );
            },
        });
        app = new ClassicGame(canvas, { definition });
        app.repository.read = repository.read;
        await app.start();
        app.fade.cancel();
        app.game = await createGame(0);
        app.enterScreen("game");
        app.renderer.begin(320, 200);
        app.game.view = 400;
        function pointer(type, x, y = 185, options = {}) {
            const scale = Math.min(rect.width / canvas.width, rect.height / canvas.height);
            const left = rect.left + (rect.width - canvas.width * scale) / 2;
            const top = rect.top + (rect.height - canvas.height * scale) / 2;
            canvas.dispatchEvent(
                Object.assign(new Event(type, { cancelable: true }), {
                    pointerId: 7,
                    button: type === "pointermove" ? -1 : 0,
                    buttons: type === "pointerdown" || type === "pointermove" ? 1 : 0,
                    clientX: left + (x + 0.5) * scale,
                    clientY: top + (y + 0.5) * scale,
                    shiftKey: false,
                    ...options,
                }),
            );
        }
        await check({ app, canvas, captured, pointer, rect });
    } finally {
        app?.destroy();
        for (const [key, value] of saved)
            if (value === undefined) delete globalThis[key];
            else globalThis[key] = value;
    }
}

test("pointer coordinates account for centered black bars and viewport resizing", async () => {
    await withApp(({ app, pointer, rect }) => {
        // These are browser coordinates for image pixel 236,185 in three viewport shapes.
        for (const [width, height, clientX, clientY] of [
            [960, 720, 739.5, 656.5],
            [1200, 400, 783, 411],
            [320, 200, 266.5, 225.5],
        ]) {
            rect.width = width;
            rect.height = height;
            pointer("pointerdown", 236, 185, { clientX, clientY });
            assert.equal(app.pointer.x, 236);
            assert.equal(app.pointer.y, 185);
            assert.equal(app.game.view, 400);
            assert.ok(app.minimapDrag);
            pointer("pointerup", 236);
        }
    });
});

test("classic editions share smooth horizontal trackpad scrolling and mouse-wheel steps", async () => {
    await withApp(({ app, pointer, rect }) => {
        rect.width = 640;
        rect.height = 400;
        app.game.paused = true;
        let assignments = 0;
        app.game.assign = () => assignments++;
        const wheel = (deltaX, deltaY, options = {}) =>
            pointer("wheel", 160, 80, { deltaX, deltaY, deltaMode: 0, ...options });
        wheel(0, 120);
        assert.equal(app.game.view, 432);
        wheel(0, -120);
        assert.equal(app.game.view, 400);
        wheel(32, 16);
        assert.equal(app.game.view, 412);
        wheel(0, 16);
        assert.equal(app.game.view, 412, "Classic levels have no vertical camera travel");
        for (let event = 0; event < 16; event++) wheel(0.5, 0.5);
        assert.equal(app.game.view, 415, "Fractions survive fresh camera snapshots");
        wheel(8000, 0);
        assert.equal(app.game.view, 1280);
        wheel(-8, 0);
        assert.equal(app.game.view, 1277);
        wheel(-8000, 0);
        assert.equal(app.game.view, 16);
        wheel(8, 0);
        assert.equal(app.game.view, 19);
        wheel(32, 16, { ctrlKey: true });
        assert.equal(app.game.view, 19);
        assert.equal(assignments, 0);
        assert.equal(app.mapDrag.active, false);
        app.enterScreen("menu");
        wheel(32, 16);
        assert.equal(app.game.view, 19);
    });
});

test("black bars ignore clicks and wheel input while the game image remains interactive", async () => {
    await withApp(({ app, canvas, pointer, rect }) => {
        rect.width = 1200;
        rect.height = 400;
        let assignments = 0;
        app.game.assign = () => assignments++;
        app.edgeScroll = true;
        app.game.paused = true;
        // Events outside the centered canvas must not affect gameplay, even during capture.
        const bar = { clientX: 100, clientY: 200 };
        pointer("pointerdown", 0, 80, bar);
        assert.equal(assignments, 0);
        app.tick();
        assert.equal(app.game.view, 400);
        pointer("wheel", 0, 80, { ...bar, deltaY: 120 });
        assert.equal(app.game.view, 400);
        pointer("wheel", 200, 80, { deltaY: 120 });
        assert.equal(app.game.view, 432);

        app.enterScreen("menu");
        app.renderer.begin(640, 350);
        let starts = 0;
        app.preview = () => starts++;
        pointer("pointerdown", 0, 0, bar);
        assert.equal(starts, 0);
        pointer("pointerdown", 320, 330);
        assert.equal(starts, 1);
        assert.equal(canvas.hasPointerCapture(7), false);
    });
});

test("dragging the minimap rectangle keeps the grab offset on a scaled canvas", async () => {
    await withApp(({ app, captured, pointer }) => {
        const skills = app.game.skills.slice();
        const selected = app.game.selectedSkill;
        // The viewport starts at minimap column 232; grab four columns from its left edge.
        pointer("pointerdown", 236);
        assert.ok(captured.has(7));
        assert.equal(app.game.view, 400);
        pointer("pointermove", 246);
        assert.equal(app.game.view, 558);
        pointer("pointerup", 246);
        assert.equal(app.minimapDrag, null);
        assert.equal(captured.size, 0);
        pointer("pointermove", 270, 185, { buttons: 0 });
        assert.equal(app.game.view, 558);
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
        assert.equal(app.game.view, 558);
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
        assert.equal(app.game.view, 964);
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
        assert.equal(app.game.view, 558);
        pointer("pointermove", 280, 185, { buttons: 0 });
        assert.equal(app.game.view, 558);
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
        assert.equal(app.minimapDrag, null);
        assert.equal(app.fastForwardPointer, 7);
        assert.ok(captured.has(7));
        pointer("pointerup", 280, 185, { button: 2 });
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

test("holding right mouse runs 60 updates per second until release, including outside the canvas", async () => {
    await withApp(({ app, captured, pointer }) => {
        app.renderScreen = () => {};
        app.frame(0);
        app.frame(1000);
        assert.equal(app.game.tickCount, 17);
        pointer("pointerdown", 100, 80, { button: 2, buttons: 2 });
        assert.ok(captured.has(7));
        app.frame(2000);
        assert.equal(app.game.tickCount, 77);
        pointer("pointerup", -30, -30, { button: 2 });
        assert.equal(app.fastForwardPointer, null);
        assert.equal(captured.size, 0);
        app.frame(3000);
        assert.equal(app.game.tickCount, 94);
    });
});

test("fast forward keeps pause behavior and ignores other pointers or left-button release", async () => {
    await withApp(({ app, captured, pointer }) => {
        app.renderScreen = () => {};
        app.game.paused = true;
        app.frame(0);
        pointer("pointerdown", 100, 80, { button: 2, buttons: 2 });
        pointer("pointerup", 100, 80, { pointerId: 8, button: 2 });
        pointer("pointerup", 100, 80, { button: 0, buttons: 2 });
        assert.equal(app.fastForwardPointer, 7);
        assert.ok(captured.has(7));
        app.frame(1000);
        assert.equal(app.game.tickCount, 0);
        app.game.paused = false;
        app.frame(2000);
        assert.equal(app.game.tickCount, 60);
    });
});

test("missing buttons, cancellation, focus loss and transitions cancel temporary speed", async () => {
    for (const cancel of [
        ({ pointer }) => pointer("pointermove", 100, 80, { buttons: 0 }),
        ({ pointer }) => pointer("pointercancel", 100, 80),
        ({ canvas, captured }) => {
            captured.clear();
            canvas.dispatchEvent(Object.assign(new Event("lostpointercapture"), { pointerId: 7 }));
        },
        () => window.dispatchEvent(new Event("blur")),
        () =>
            window.dispatchEvent(
                Object.assign(new Event("pointerup"), { pointerId: 7, buttons: 0 }),
            ),
        () => {
            document.hidden = true;
            document.dispatchEvent(new Event("visibilitychange"));
        },
        ({ app }) => app.setScreen("menu"),
        ({ app }) => app.enterScreen("menu"),
        ({ app }) => app.destroy(),
    ]) {
        await withApp((context) => {
            const { app, captured, pointer } = context;
            pointer("pointerdown", 100, 80, { button: 2, buttons: 2 });
            assert.equal(app.fastForwardPointer, 7);
            cancel(context);
            assert.equal(app.fastForwardPointer, null);
            assert.equal(captured.size, 0);
        });
    }
});

test("fast forward stays off in menus, fades and black bars", async () => {
    await withApp(({ app, captured, pointer }) => {
        app.click = () => {};
        pointer("pointerdown", -30, -30, { button: 2, buttons: 2 });
        assert.equal(app.fastForwardPointer, null);
        app.fade.start("out", 60);
        pointer("pointerdown", 100, 80, { button: 2, buttons: 2 });
        assert.equal(app.fastForwardPointer, null);
        app.fade.cancel();
        app.enterScreen("menu");
        pointer("pointerdown", 100, 80, { button: 2, buttons: 2 });
        assert.equal(app.fastForwardPointer, null);
        assert.equal(captured.size, 0);
    });
});

test("left-button presses still assign skills and share minimap capture during fast forward", async () => {
    await withApp(({ app, captured, pointer }) => {
        let assignments = 0;
        app.game.lemmings.push({ x: 500, y: 85, alive: true });
        app.game.assign = () => assignments++;
        pointer("pointerdown", 100, 80, { button: 2, buttons: 2 });
        pointer("pointermove", 100, 80, { button: 0, buttons: 3 });
        assert.equal(assignments, 1);
        pointer("pointermove", 101, 80, { buttons: 3 });
        assert.equal(assignments, 1);
        pointer("pointermove", 236, 185, { button: 0, buttons: 3 });
        assert.ok(app.minimapDrag);
        pointer("pointermove", 246, 185, { button: 2, buttons: 1 });
        assert.equal(app.fastForwardPointer, null);
        assert.ok(app.minimapDrag);
        assert.ok(captured.has(7));
        pointer("pointerup", 246);
        assert.equal(captured.size, 0);

        pointer("pointerdown", 236);
        pointer("pointermove", 236, 185, { button: 2, buttons: 3 });
        pointer("pointermove", 236, 185, { button: 0, buttons: 2 });
        assert.equal(app.minimapDrag, null);
        assert.equal(app.fastForwardPointer, 7);
        assert.ok(captured.has(7));
        pointer("pointerup", 236, 185, { button: 2 });
        assert.equal(app.fastForwardPointer, null);
        assert.equal(captured.size, 0);
    });
});

test("release-rate buttons change once, then repeat after 400 ms at 50 ms intervals", async () => {
    for (const [x, delta] of [
        [8, -1],
        [24, 1],
    ]) {
        await withApp(({ app, captured, pointer }) => {
            app.renderScreen = () => {};
            app.game.releaseRate = 75;
            const before = performance.now();
            pointer("pointerdown", x);
            const after = performance.now();
            assert.equal(app.game.releaseRate, 75 + delta);
            assert.ok(captured.has(7));
            const next = app.releaseRateHold.nextRepeat;
            assert.ok(next >= before + 400 && next <= after + 400);
            app.frame(next - 1);
            assert.equal(app.game.releaseRate, 75 + delta);
            app.frame(next);
            assert.equal(app.game.releaseRate, 75 + 2 * delta);
            app.frame(next + 49);
            assert.equal(app.game.releaseRate, 75 + 2 * delta);
            app.frame(next + 50);
            assert.equal(app.game.releaseRate, 75 + 3 * delta);
            app.frame(next + 200);
            assert.equal(app.game.releaseRate, 75 + 6 * delta);
            pointer("pointerup", -30, -30);
            assert.equal(app.releaseRateHold, null);
            assert.equal(captured.size, 0);
            app.frame(next + 1000);
            assert.equal(app.game.releaseRate, 75 + 6 * delta);
        });
    }
});

test("release-rate hold respects the original limits and pause behavior", async () => {
    await withApp(({ app, pointer }) => {
        app.game.releaseRate = 98;
        pointer("pointerdown", 24);
        app.repeatReleaseRate(app.releaseRateHold.nextRepeat + 1000);
        assert.equal(app.game.releaseRate, 99);
        pointer("pointerup", 24);
        app.game.releaseRate = app.game.level.rate + 1;
        pointer("pointerdown", 8);
        app.repeatReleaseRate(app.releaseRateHold.nextRepeat + 1000);
        assert.equal(app.game.releaseRate, app.game.level.rate);
        pointer("pointerup", 8);
        app.game.releaseRate = 75;
        app.game.paused = true;
        pointer("pointerdown", 24);
        app.repeatReleaseRate(app.releaseRateHold.nextRepeat + 1000);
        assert.equal(app.game.releaseRate, 75);
        app.game.paused = false;
        app.repeatReleaseRate(app.releaseRateHold.nextRepeat);
        assert.equal(app.game.releaseRate, 76);
    });
});

test("leaving a rate button, missing buttons and cancellation stop repeating", async () => {
    for (const cancel of [
        ({ pointer }) => pointer("pointermove", 40),
        ({ pointer }) => pointer("pointermove", 8),
        ({ pointer }) => pointer("pointermove", 24, 185, { buttons: 0 }),
        ({ pointer }) => pointer("pointercancel", 24),
        ({ canvas, captured }) => {
            captured.clear();
            canvas.dispatchEvent(Object.assign(new Event("lostpointercapture"), { pointerId: 7 }));
        },
        () => window.dispatchEvent(new Event("blur")),
        () =>
            window.dispatchEvent(
                Object.assign(new Event("pointerup"), { pointerId: 7, buttons: 0 }),
            ),
        () => {
            document.hidden = true;
            document.dispatchEvent(new Event("visibilitychange"));
        },
        ({ app }) => app.setScreen("menu"),
        ({ app }) => app.enterScreen("menu"),
        ({ app }) => app.destroy(),
    ]) {
        await withApp((context) => {
            const { app, captured, pointer } = context;
            pointer("pointerdown", 24);
            const rate = app.game.releaseRate;
            const next = app.releaseRateHold.nextRepeat;
            cancel(context);
            assert.equal(app.releaseRateHold, null);
            assert.equal(captured.size, 0);
            app.repeatReleaseRate(next + 1000);
            assert.equal(app.game.releaseRate, rate);
        });
    }
});

test("rate repeat ignores other pointers and stays at the same pace during fast forward", async () => {
    await withApp(({ app, captured, pointer }) => {
        app.game.releaseRate = 75;
        pointer("pointerdown", 24);
        const next = app.releaseRateHold.nextRepeat;
        pointer("pointermove", 100, 80, { pointerId: 8 });
        pointer("pointerup", 24, 185, { pointerId: 8 });
        assert.equal(app.releaseRateHold.pointerId, 7);
        pointer("pointermove", 24, 185, { button: 2, buttons: 3 });
        assert.equal(app.fastForwardPointer, 7);
        app.repeatReleaseRate(next + 100);
        assert.equal(app.game.releaseRate, 79);
        pointer("pointermove", 24, 185, { button: 2, buttons: 1 });
        assert.equal(app.fastForwardPointer, null);
        assert.ok(app.releaseRateHold);
        assert.ok(captured.has(7));
        pointer("pointerup", 24);
        assert.equal(captured.size, 0);

        pointer("pointerdown", 24, 185, { button: 2, buttons: 2 });
        pointer("pointermove", 24, 185, { button: 0, buttons: 3 });
        assert.ok(app.releaseRateHold);
        pointer("pointermove", 24, 185, { button: 0, buttons: 2 });
        assert.equal(app.releaseRateHold, null);
        assert.equal(app.fastForwardPointer, 7);
        assert.ok(captured.has(7));
        pointer("pointerup", 24, 185, { button: 2 });
        assert.equal(captured.size, 0);
    });
});

test("middle-button dragging grabs the level on a scaled canvas without assigning skills", async () => {
    await withApp(({ app, captured, pointer }) => {
        let assignments = 0;
        app.game.assign = () => assignments++;
        pointer("pointerdown", 160, 80, { button: 1, buttons: 4 });
        assert.ok(app.mapDrag.active);
        assert.ok(captured.has(7));
        pointer("pointermove", 184, 100, { buttons: 4 });
        assert.equal(app.game.view, 376);
        assert.equal(app.pointer.x, 184);
        assert.equal(app.pointer.y, 100);
        pointer("pointermove", 120, 100, { buttons: 4 });
        assert.equal(app.game.view, 440);
        pointer("pointermove", 120, 140, { buttons: 4 });
        assert.equal(app.game.view, 440);
        // Pressing a second button during a drag must not assign a skill.
        pointer("pointermove", 120, 80, { button: 0, buttons: 5 });
        pointer("pointerup", 120, 80, { button: 0, buttons: 4 });
        assert.ok(app.mapDrag.active);
        pointer("pointerup", 120, 80, { button: 1 });
        assert.equal(app.mapDrag.active, false);
        assert.equal(captured.size, 0);
        pointer("pointermove", 200, 80, { buttons: 0 });
        assert.equal(app.game.view, 440);
        assert.equal(assignments, 0);
    });
});

test("map dragging retains small movements, respects limits and works while paused", async () => {
    await withApp(({ app, pointer }) => {
        app.game.paused = true;
        app.edgeScroll = true;
        pointer("pointerdown", 160, 80, { button: 1, buttons: 4 });
        for (let x = 159; x >= 152; x--) {
            pointer("pointermove", x, 80, { buttons: 4 });
            assert.equal(app.game.view, 400 + 160 - x);
        }
        assert.equal(app.game.view, 408);
        pointer("pointermove", 1000, 80, { buttons: 4 });
        assert.equal(app.game.view, 16);
        pointer("pointermove", 984, 80, { buttons: 4 });
        assert.equal(app.game.view, 32);
        pointer("pointermove", -1000, 80, { buttons: 4 });
        assert.equal(app.game.view, 1280);
        pointer("pointermove", 0, 80, { buttons: 4 });
        assert.equal(app.game.view, 280);
        app.tick();
        assert.equal(app.game.view, 280);
    });
});

test("dragging accumulates subpixel input and keeps the camera on individual game pixels", async () => {
    await withApp(({ app, pointer, rect }) => {
        rect.width = 1280;
        rect.height = 800;
        pointer("pointerdown", 160, 80, { button: 1, buttons: 4 });
        // At scale four, each CSS pixel moves the camera by a quarter of a game pixel.
        for (let step = 1; step <= 8; step++) {
            pointer("pointermove", 160 - step / 4, 80, { buttons: 4 });
            assert.equal(app.game.view, Math.round(400 + step / 4));
        }
        pointer("pointerup", 158, 80, { button: 1 });
        assert.equal(app.game.view, 402);
        pointer("pointerdown", 160, 80, { button: 1, buttons: 4 });
        pointer("pointermove", 161, 80, { buttons: 4 });
        pointer("pointerup", 161, 80, { button: 1 });
        assert.equal(app.game.view, 401);
    });
});

test("left and single-touch drags start on empty terrain and keep the original target", async () => {
    await withApp(({ app, pointer, captured }) => {
        const lemming = { x: 500, y: 85, alive: true };
        app.game.lemmings.push(lemming);
        const assignments = [];
        app.game.assign = (actor) => assignments.push(actor);
        for (const pointerType of ["mouse", "touch"]) {
            const options = { pointerType };
            app.game.view = 400;
            pointer("pointerdown", 100, 80, options);
            pointer("pointermove", 145, 80, options);
            pointer("pointerup", 145, 80, options);
            assert.equal(app.game.view, 400);
            assert.deepEqual(assignments.splice(0), [lemming]);

            pointer("pointerdown", 145, 80, options);
            pointer("pointermove", 100, 80, options);
            pointer("pointerup", 100, 80, options);
            assert.equal(app.game.view, 445);
            assert.equal(captured.size, 0);
            assert.deepEqual(assignments, []);
        }
        pointer("pointerdown", 55, 80, { button: 1, buttons: 4 });
        pointer("pointermove", 65, 80, { buttons: 4 });
        pointer("pointerup", 65, 80, { button: 1 });
        assert.equal(app.game.view, 435);
        assert.deepEqual(assignments, []);
    });
});

test("two-finger dragging moves one game pixel at a time in both directions", async () => {
    await withApp(({ app, pointer }) => {
        const first = { pointerType: "touch" };
        const second = { pointerType: "touch", pointerId: 8 };
        pointer("pointerdown", 100, 80, first);
        pointer("pointerdown", 180, 80, second);
        pointer("pointermove", 102, 80, first);
        assert.equal(app.game.view, 399);
        pointer("pointermove", 182, 80, second);
        assert.equal(app.game.view, 398);
        pointer("pointermove", 100, 80, first);
        assert.equal(app.game.view, 399);
        pointer("pointermove", 180, 80, second);
        assert.equal(app.game.view, 400);
    });
});

test("two fingers drag by their center and the first finger assigns immediately", async () => {
    await withApp(({ app, captured, pointer }) => {
        let assignments = 0;
        app.game.lemmings.push({ x: 500, y: 85, alive: true }, { x: 468, y: 85, alive: true });
        app.game.assign = () => assignments++;
        const first = { pointerType: "touch" };
        const second = { pointerType: "touch", pointerId: 8 };
        pointer("pointerdown", 100, 80, first);
        assert.equal(assignments, 1);
        pointer("pointermove", 116, 80, first);
        assert.equal(app.game.view, 400);
        pointer("pointerdown", 180, 80, second);
        assert.equal(assignments, 1);
        assert.equal(captured.size, 2);
        pointer("pointermove", 148, 80, first);
        pointer("pointermove", 212, 80, second);
        assert.equal(app.game.view, 368);
        pointer("pointerup", 148, 80, first);
        assert.equal(captured.size, 1);
        pointer("pointermove", 244, 80, second);
        assert.equal(app.game.view, 368);
        pointer("pointerup", 244, 80, second);
        assert.equal(captured.size, 0);
        assert.equal(app.mapDrag.active, false);
        assert.equal(assignments, 1);
        pointer("pointerdown", 100, 80, first);
        assert.equal(assignments, 2);
    });
});

test("adding and removing a third finger rebases the drag without camera jumps", async () => {
    await withApp(({ app, pointer }) => {
        const touch = (pointerId) => ({ pointerType: "touch", pointerId });
        pointer("pointerdown", 100, 80, touch(7));
        pointer("pointerdown", 200, 80, touch(8));
        pointer("pointerdown", 300, 80, touch(9));
        assert.equal(app.game.view, 400);
        for (const [id, x] of [
            [7, 124],
            [8, 224],
            [9, 324],
        ])
            pointer("pointermove", x, 80, touch(id));
        assert.equal(app.game.view, 376);
        pointer("pointerup", 324, 80, touch(9));
        assert.equal(app.game.view, 376);
        pointer("pointermove", 148, 80, touch(7));
        pointer("pointermove", 248, 80, touch(8));
        assert.equal(app.game.view, 352);
    });
});

test("map drag cancellation releases capture and prevents further scrolling", async () => {
    for (const touch of [false, true]) {
        for (const cancel of [
            ({ pointer }) => pointer("pointercancel", 160, 80),
            ({ canvas }) =>
                canvas.dispatchEvent(
                    Object.assign(new Event("lostpointercapture"), { pointerId: 7 }),
                ),
            () => window.dispatchEvent(new Event("blur")),
            () => {
                document.hidden = true;
                document.dispatchEvent(new Event("visibilitychange"));
            },
            ({ app }) => app.setScreen("menu"),
            ({ app }) => app.enterScreen("menu"),
            ({ app }) => app.destroy(),
        ]) {
            await withApp((context) => {
                const { app, captured, pointer } = context;
                const options = touch ? { pointerType: "touch" } : { button: 1, buttons: 4 };
                pointer("pointerdown", 100, 80, options);
                if (touch) pointer("pointerdown", 200, 80, { ...options, pointerId: 8 });
                cancel(context);
                assert.equal(app.mapDrag.drag, null);
                pointer("pointermove", 80, 80, { ...options, button: -1 });
                assert.equal(app.game.view, 400);
                // Cancellation of one touch keeps only the other finger captured until release.
                pointer("pointerup", 200, 80, { pointerType: "touch", pointerId: 8 });
                assert.equal(app.mapDrag.active, false);
                assert.equal(captured.size, 0);
            });
        }
    }
});

test("middle dragging shares capture with fast forward and detects a missing button", async () => {
    await withApp(({ app, captured, pointer }) => {
        pointer("pointerdown", 160, 80, { button: 2, buttons: 2 });
        pointer("pointermove", 160, 80, { button: 1, buttons: 6 });
        assert.ok(app.mapDrag.active);
        assert.equal(app.fastForwardPointer, 7);
        pointer("pointermove", 184, 80, { buttons: 6 });
        assert.equal(app.game.view, 376);
        pointer("pointermove", 184, 80, { button: 1, buttons: 2 });
        assert.equal(app.mapDrag.active, false);
        assert.equal(app.fastForwardPointer, 7);
        assert.ok(captured.has(7));
        pointer("pointerup", 184, 80, { button: 2 });
        assert.equal(captured.size, 0);

        pointer("pointerdown", 160, 80, { button: 1, buttons: 4 });
        pointer("pointermove", 160, 80, { button: 2, buttons: 6 });
        pointer("pointermove", 160, 80, { button: 2, buttons: 4 });
        assert.equal(app.fastForwardPointer, null);
        assert.ok(app.mapDrag.active);
        assert.ok(captured.has(7));
        window.dispatchEvent(Object.assign(new Event("pointerup"), { pointerId: 7, buttons: 0 }));
        assert.equal(app.mapDrag.active, false);
        assert.equal(captured.size, 0);
    });
});

test("map dragging does not start on the toolbar, in black bars, menus or fades", async () => {
    await withApp(({ app, captured, pointer }) => {
        for (const [x, y] of [
            [-1, 80],
            [320, 80],
            [100, 160],
            [100, 185],
        ]) {
            pointer("pointerdown", x, y, { button: 1, buttons: 4 });
            assert.equal(app.mapDrag.active, false);
        }
        app.fade.start("out", 60);
        pointer("pointerdown", 100, 80, { button: 1, buttons: 4 });
        pointer("pointerdown", 100, 80, { pointerType: "touch" });
        assert.equal(app.mapDrag.active, false);
        app.fade.cancel();
        app.enterScreen("menu");
        app.click = () => {};
        pointer("pointerdown", 100, 80, { button: 1, buttons: 4 });
        pointer("pointerdown", 100, 80, { pointerType: "touch" });
        assert.equal(app.mapDrag.active, false);
        assert.equal(captured.size, 0);
    });
});
