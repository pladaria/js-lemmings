import { setMaxListeners } from "node:events";
import { lightAt, appendBatch, modelLight } from "../src/engines/revolution/rendering/lighting.mjs";
import { hoboGlyphs } from "../src/engines/revolution/rendering/font.mjs";
import { RevolutionGame } from "../src/engines/revolution/game.mjs";
import { Blend, MODEL_VERTEX_SIZE } from "../src/engines/revolution/resources/model.mjs";
import { checkSwitches, checkTraps } from "../src/engines/revolution/triggers.mjs";
import {
    ACID_LEMMING,
    WEASEL,
    HAZARD,
    BLOCKED,
    PASS_THROUGH,
    TRAMPOLINE,
    PUNCHES,
    ACID,
    LAVA,
    GRAVITY_PAD,
    CRUMBLING,
    Action,
    change,
    bodyRow,
    GATE,
    STEEL,
    SOLID,
    WATER,
    WATER_LEMMING,
} from "../src/engines/revolution/actions.mjs";
import { advanceWater } from "../src/engines/revolution/water.mjs";
import {
    waterMesh,
    waterGlows,
    reflections,
    waterOpacity,
} from "../src/engines/revolution/rendering/water.mjs";
import {
    partTransform,
    sortOverlay,
    materialOffset,
    effectFrame,
} from "../src/engines/revolution/rendering/models.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import config from "../src/games/revolution/configuration.mjs";
import {
    entryView,
    VIEW_DISTANCE,
    VIEW_HEIGHT,
} from "../src/engines/revolution/rendering/camera.mjs";
import { CursorMode, followCursor } from "../src/engines/revolution/controls.mjs";
import {
    RevolutionRenderer,
    renderSize,
    perspective,
} from "../src/engines/revolution/rendering/renderer.mjs";
import { impactPosition, particleHeight } from "../src/engines/revolution/rendering/debris.mjs";
import { stepMesh, stepPose } from "../src/engines/revolution/rendering/builder.mjs";
import {
    spriteColumn,
    spriteOrigin,
    fishPlacement,
    cylinderPoint,
} from "../src/engines/revolution/rendering/actors.mjs";
import {
    gridPoint,
    cylinderMesh,
    cylinderWalls,
    moveGateVertices,
    visibleTerrain,
} from "../src/engines/revolution/rendering/cylinder.mjs";
import {
    ATLAS_WIDTH,
    ATLAS_HEIGHT,
    COLUMNS,
    ROWS,
    readLevel,
    readLevelMap,
} from "../src/engines/revolution/resources/level.mjs";
import {
    actorFiles,
    readActors,
    readImpact,
    readSceneryAssets,
} from "../src/engines/revolution/resources/sprites.mjs";
import { Simulation } from "../src/engines/revolution/simulation.mjs";
import { readInterface, campaignStates } from "../src/engines/revolution/resources/interface.mjs";
import {
    RevolutionInterface,
    Screen,
    interfacePoint,
    skillAt,
} from "../src/engines/revolution/rendering/interface.mjs";
import { levelTrack, soundLevels } from "../src/engines/revolution/audio.mjs";
import {
    readRescues,
    recordRescue,
    markEndingPlayed,
    resetRescues,
} from "../src/engines/revolution/progress.mjs";
import { exportSaves, importSaves } from "../src/launcher/save-files.mjs";

test("Revolution widescreen preserves vertical projection and pixel scale", () => {
    for (const [aspectRatio, width] of [
        ["4:3", 1920],
        ["16:9", 2560],
    ]) {
        assert.deepEqual(renderSize({ resolution: 1440, aspectRatio }), { width, height: 1440 });
        const [x, y] = perspective(width, 1440);
        assert.equal(y, perspective(640, 480)[1]);
        assert.ok(Math.abs(width * x - 1440 * y) < 1e-8);
    }
    assert.throws(() => renderSize({ resolution: 0, aspectRatio: "4:3" }), RangeError);
});

test("Revolution attenuates and pans positional effects as the cylinder rotates", () => {
    const camera = { column: 0, height: 0, distance: VIEW_DISTANCE };
    assert.deepEqual(soundLevels([0, 48, 55], camera), [1, 1]);
    const [left, right] = soundLevels([25, 48, 40], camera);
    assert.ok(left > right && right > 0);
    assert.deepEqual(soundLevels([-25, 48, 40], camera), [right, left]);
    camera.column = 128;
    const [far] = soundLevels([0, 48, 55], camera);
    assert.ok(far < 0.2 && far > 0);
    camera.distance /= 2;
    assert.ok(soundLevels([0, 48, 55], camera)[0] < far);
});

test("Revolution ranks overlapping lemmings by action before distance and filters direction", () => {
    const canvas = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 480 }) };
    const walker = { action: Action.WALK, direction: 1 };
    const digger = { action: Action.DIG, direction: -1 };
    const renderer = Object.assign(Object.create(RevolutionRenderer.prototype), {
        gl: { canvas },
        targets: [walker, digger].map((actor, i) => ({ actor, x: i * 0.01, y: 0, w: 0.1, h: 0.1 })),
    });
    const sim = { canAssign: () => true };
    assert.equal(renderer.pick(320, 240, sim), digger);
    assert.equal(renderer.pick(320, 240, sim, 1), walker);
    assert.equal(renderer.pick(320, 240, sim, -1), digger);
    sim.canAssign = (actor) => actor !== digger;
    assert.equal(renderer.pick(320, 240, sim, -1), null);
    assert.equal(renderer.pick(320, 240, sim), walker);
});

test("Revolution dead zone follows the cursor only beyond its zoom-dependent limits", () => {
    const camera = { column: 0, height: 0, distance: VIEW_DISTANCE };
    const rect = { left: 0, top: 0, width: 640, height: 480 };
    let aim = followCursor(camera, CursorMode.DEAD_ZONE, rect, null, 24, 0);
    assert.equal(camera.column, 0);
    aim = followCursor(camera, CursorMode.DEAD_ZONE, rect, aim, 48, 0);
    assert.equal(camera.column, 10);
    camera.distance /= 2;
    aim = followCursor(camera, CursorMode.DEAD_ZONE, rect, aim, 0, 0);
    assert.equal(camera.column, 18);
    aim = followCursor(camera, CursorMode.FIXED, rect, aim, 0, -200);
    assert.equal(camera.column, 30);
    assert.equal(aim.x, 320);
    assert.equal(camera.height, 47.5);
});

test("Revolution level shortcuts require the local server's DEV flag", (t) => {
    const canvas = Object.assign(new EventTarget(), { style: {} });
    const game = new RevolutionGame(canvas, {});
    game.audio = { unlock() {} };
    game.index = 9;
    const changes = [];
    game.changeLevel = (index) => changes.push(index);
    setMaxListeners(16, game.lifecycle.signal);
    game.installInput();
    game.show(Screen.PLAY);
    t.after(() => {
        delete globalThis.__DEV__;
        game.lifecycle.abort();
    });
    const press = (key) => canvas.dispatchEvent(Object.assign(new Event("keydown"), { key }));
    press("PageDown");
    press("PageUp");
    assert.deepEqual(changes, []);
    globalThis.__DEV__ = true;
    press("PageDown");
    press("PageUp");
    assert.deepEqual(changes, [10, 8]);
});

test("Revolution entry moves along Z and turns once without changing the player's view", () => {
    const camera = { column: 210, height: 0, distance: VIEW_DISTANCE };
    const start = entryView(camera, 0);
    assert.equal(start.distance, VIEW_DISTANCE + 350);
    assert.ok(
        Math.abs(start.height + (VIEW_HEIGHT * start.distance) / VIEW_DISTANCE - VIEW_HEIGHT) <
            1e-10,
    );
    assert.equal(entryView(camera, 1).distance, VIEW_DISTANCE + 87.5);
    assert.equal(entryView(camera, 1.5).column, 242);
    assert.equal(entryView(camera, 2).column, 82);
    assert.equal(entryView(camera, 2).distance, VIEW_DISTANCE);
    assert.equal(entryView(camera, 2.5).column, 178);
    assert.equal(entryView(camera, 3), camera);
    assert.equal(camera.column, 210);
});

test("Revolution keeps the original balloon proportions and HUD anchors", () => {
    const ui = Object.create(RevolutionInterface.prototype);
    const draws = [];
    ui.batch = { draw: (image, ...args) => draws.push([image, ...args]) };
    ui.statusIcons = "atlas";
    for (const offset of [0, 214]) {
        draws.length = 0;
        ui.drawStatusIcons(offset);
        for (const [, , , width, height, source] of draws) {
            assert.equal(source.y, 32);
            assert.equal(source.width, width * 16);
            assert.equal(source.height, height * 16);
        }
        assert.deepEqual(
            draws.map(([image, x, y, w, h]) => [image, x - offset, y, w, h]),
            [
                ["atlas", 557, 15, 26, 32],
                ["atlas", 579, 395, 26, 32],
                ["atlas", 560, 53, 20, 32],
            ],
        );
    }
    ui.statusIcons = null;
    ui.images = new Map(["^OUT", "^SAVED", "^TIME"].map((key) => [key, key]));
    draws.length = 0;
    ui.drawStatusIcons(0);
    assert.deepEqual(draws, [
        ["^OUT", 557, 15],
        ["^TIME", 579, 395],
        ["^SAVED", 560, 53],
    ]);
});

test("Revolution fits the enhanced paper to the viewport and centers the original map", () => {
    const name = "LEVEL SELECT BACKGROUND";
    const original = { width: 640, height: 480 };
    const draws = [];
    const ui = Object.assign(Object.create(RevolutionInterface.prototype), {
        art: { images: new Map([[name, original]]) },
        originalImages: new Map([[name, original]]),
        gl: { isContextLost: () => false },
        batch: { draw: (...args) => draws.push(args), uploadBitmap: (image) => image },
    });
    for (const width of [640, 853]) {
        ui.width = width;
        ui.margin = (width - 640) >> 1;
        ui.installEnhancements({ mapBackground: "paper" });
        ui.setEnhanced(true);
        ui.background(name);
        assert.deepEqual(draws.pop(), ["paper", 0, 0, width, 480]);
        ui.setEnhanced(false);
        ui.background(name);
        assert.deepEqual(draws.pop(), [original, ui.margin, 0, 640, 480]);
    }
});

test("Revolution moves the map return button and its hit area together", () => {
    const ui = Object.create(RevolutionInterface.prototype);
    ui.art = { lineHeight: 29 };
    ui.margin = 0;
    ui.width = 640;
    ui.drawMap = () => {};
    let outline = null;
    ui.batch = {
        begin() {},
        end() {},
        setTextOutline(width, color, opacity) {
            outline = width ? { color, opacity } : null;
        },
    };
    for (const [enhanced, focus] of [
        [false, 0],
        [true, -1],
        [true, 0],
    ]) {
        ui.setEnhanced(enhanced);
        const top = enhanced ? 430 : 440;
        ui.text = (label, x, y) => {
            assert.equal(y, top);
            if (enhanced) {
                assert.deepEqual(outline.color, [90 / 255, 49 / 255, 32 / 255, 1]);
                assert.equal(outline.opacity, focus === 0 ? 1 : 0.75);
            } else assert.equal(outline, null);
            return 180;
        };
        ui.drawMenu({ screen: Screen.MAP, focus, strings: { mainMenu: "Main menu" } });
        assert.equal(outline, null);
        assert.equal(ui.buttonAt(320, top - 1), -1);
        assert.equal(ui.buttonAt(320, top), 0);
        assert.equal(ui.buttonAt(320, top + 29), -1);
    }
});

test("Revolution scales the 4x map nodes as one group and shifts their center left", () => {
    const states = ["locked", "locked", "cleared", "cleared", "available", "available"];
    const nodes = states.map((_, i) => ({ x: 100 + i * 33, y: 150, required: i % 2 === 1 }));
    const markers = nodes.map(({ required }) => ({
        width: required ? 30 : 34,
        height: 30,
        cx: required ? 15 : 12,
        cy: required ? 15 : 13,
    }));
    const draws = [];
    const ui = Object.assign(Object.create(RevolutionInterface.prototype), {
        margin: 106,
        art: { nodes, markers },
        originalImages: new Map([["LEVEL SELECT OBJECTS", "original"]]),
        gl: { isContextLost: () => false },
        batch: { draw: (...args) => draws.push(args), uploadIconSheet: (image) => image },
        background() {},
    });
    ui.installEnhancements({ mapNodes: "atlas" });
    ui.setEnhanced(false);
    ui.drawMap({ states, highlight: -1 });
    const original = draws.splice(0);
    ui.setEnhanced(true);
    ui.drawMap({ states, highlight: -1 });
    assert.equal(draws.length, 6);
    let x = 0;
    for (const [i, draw] of draws.entries()) {
        const [, left, top, width, height] = original[i];
        const source = { x, y: 0, width: 4 * width, height: 4 * height };
        const centerX = ui.margin + 392;
        assert.equal(draw[0], "atlas");
        const expectedX = centerX - 32 + (left - centerX) * 0.9 + (nodes[i].required ? 4 : 0);
        assert.ok(Math.abs(draw[1] - expectedX) < 1e-9);
        assert.ok(Math.abs(draw[2] - (238 + (top - 238) * 0.9)) < 1e-9);
        assert.deepEqual(draw.slice(3), [width * 0.9, height * 0.9, source]);
        x += source.width;
    }
    assert.equal(x, 768);
});

test("Revolution aligns the stopwatch and level details on the map", () => {
    const clock = { width: 28, height: 31 };
    const markers = [{ width: 34, height: 30, cx: 12, cy: 13 }];
    markers[6] = clock;
    const draws = [];
    const ui = Object.assign(Object.create(RevolutionInterface.prototype), {
        margin: 106,
        art: { nodes: [{ x: 209, y: 205, index: 0, required: false }], markers },
        images: new Map([["LEVEL SELECT OBJECTS", "sheet"]]),
        batch: { draw: (...args) => draws.push(args) },
        background() {},
        text() {},
        statusIcons: "atlas",
    });
    const map = {
        states: ["locked"],
        levels: [{ id: "abyss", total: 15, required: 10, seconds: 600 }],
        strings: { levels: { abyss: "The Abyss" }, lemmings: "Lemmings", saveTarget: "Rescata a" },
    };
    ui.drawMap({ ...map, highlight: -1 });
    assert.equal(draws.length, 1);
    ui.drawMap({ ...map, highlight: 0 });
    assert.deepEqual(draws.at(-1), [
        "atlas",
        107,
        60,
        26,
        32,
        { x: 832, y: 32, width: 416, height: 512 },
    ]);
    ui.statusIcons = null;
    ui.drawMap({ ...map, highlight: 0 });
    assert.deepEqual(draws.at(-1), ["sheet", 106, 60, 28, 31, clock]);

    ui.enhanced = true;
    ui.enhancements = { mapBackground: "paper" };
    ui.margin = 0;
    ui.letters = new Map([["–", {}]]);
    const labels = [];
    ui.text = (label, x, y, color) => labels.push([label, x, y, color]);
    ui.drawMap({ ...map, highlight: 0 });
    const ink = [90 / 255, 49 / 255, 32 / 255, 1];
    assert.deepEqual(labels, [
        ["15 Lemmings – Rescata a 10", 86, 28, ink],
        ["The Abyss", 86, 58, ink],
        ["10:00", 86, 88, ink],
    ]);
    assert.deepEqual(draws.at(-1), ["sheet", 52, 84, 28, 31, clock]);
    assert.deepEqual(draws.at(-2).slice(3, 5), [34 * 0.9, 30 * 0.9]);
});

test("Revolution keeps the original entry animation and fades in unstretched enhanced text", () => {
    for (const width of [640, 854]) {
        const ui = Object.create(RevolutionInterface.prototype);
        ui.art = { lineHeight: 29 };
        ui.width = width;
        ui.enhanced = false;
        ui.glyphs = () => [{ width: 100 }];
        const draw = (entryTime) => {
            let result;
            ui.text = (text, x, y, color, align, sx, sy, additive) => {
                assert.deepEqual(color.slice(0, 3), [17 / 255, 1, 1]);
                assert.equal(align, "left");
                assert.ok(Math.abs(x + 50 * sx - width / 2) < 1e-9);
                if (ui.enhanced) assert.equal(sx, sy);
                assert.equal(additive, entryTime > 3.5);
                result = [text, y, color[3], Math.round(100 * sx), Math.round(29 * sy)];
            };
            ui.drawEntryMessage({ entryTime, strings: { letsGo: "¡Vamos!" } });
            return result;
        };
        assert.equal(draw(1.9), undefined);
        assert.deepEqual(draw(2.5), ["¡Vamos!", -10, 1, 1840, 460]);
        assert.deepEqual(draw(3), ["¡Vamos!", 180, 1, 320, 80]);
        assert.deepEqual(draw(3.5), draw(3));
        assert.deepEqual(draw(4), ["¡Vamos!", 180, 0.5, 320, 80]);
        assert.equal(draw(4.5), undefined);

        ui.enhanced = true;
        assert.deepEqual(draw(2), ["¡Vamos!", -580, 0, 5517, 1600]);
        assert.deepEqual(draw(2.5), ["¡Vamos!", -10, 0.5 / 0.85, 1586, 460]);
        assert.equal(draw(2.85)[2], 1);
        assert.deepEqual(draw(3), ["¡Vamos!", 180, 1, 276, 80]);
        assert.deepEqual(draw(3.5), draw(3));
        assert.deepEqual(draw(4), ["¡Vamos!", 180, 0.5, 276, 80]);
        assert.equal(draw(4.5), undefined);
    }
});

test("Revolution caps a stalled frame before repeating fast-forward updates", (t) => {
    const game = new RevolutionGame({ style: {} }, {});
    let frame;
    globalThis.requestAnimationFrame = (draw) => {
        frame = draw;
        return 1;
    };
    t.after(() => delete globalThis.requestAnimationFrame);
    const steps = [];
    game.renderer = { draw() {} };
    game.audio = { updatePositions() {} };
    game.ui = { drawGameplay() {} };
    game.simulation = { advance: (dt) => steps.push(dt) };
    game.show(Screen.PLAY);
    game.lastFrame = 100;
    game.keyFast = true;
    frame(900);
    assert.deepEqual(steps, Array(7).fill(0.1));
    game.keyFast = false;
    frame(916);
    assert.equal(steps.at(-1), 0.016);
});

test("Revolution cycles stocked skills, queues half turns and refuses pause in LEMTRIS", () => {
    const canvas = Object.assign(new EventTarget(), { style: {} });
    const game = new RevolutionGame(canvas, {});
    game.ui = { images: new Map() };
    const sounds = [];
    game.audio = {
        unlock() {},
        effect(name) {
            sounds.push(name);
        },
        pauseMusic() {},
    };
    setMaxListeners(16, game.lifecycle.signal);
    game.installInput();
    game.show(Screen.PLAY);
    const sim = (game.simulation = {
        level: { id: "e10_kf_1" },
        elapsed: 0,
        skill: "Climb",
        skills: new Map([
            ["Climb", 1],
            ["Float", 0],
            ["Build", 2],
        ]),
        selectSkill: Simulation.prototype.selectSkill,
    });
    game.camera = { column: 32, height: 0, distance: VIEW_DISTANCE };
    const press = (code) =>
        canvas.dispatchEvent(Object.assign(new Event("keydown"), { code, key: code }));
    press("KeyZ");
    assert.equal(sim.skill, "Build");
    press("ArrowDown");
    assert.equal(sim.skill, "Climb");
    press("KeyA");
    assert.equal(sim.skill, "Build");
    press("ArrowUp");
    assert.equal(sim.skill, "Climb");
    press("Backspace");
    game.advanceTurn(0.192);
    assert.equal(game.camera.column, 152);
    press("Backspace");
    game.advanceTurn(0.576);
    assert.equal(game.camera.column, 32);
    press("KeyP");
    assert.equal(sounds.at(-1), "witch");
    assert.ok(!game.paused);
    sim.level.id = "normal";
    press("KeyP");
    assert.ok(game.paused);
    game.lifecycle.abort();
});

test("Revolution holds fast-forward with the right mouse button without dragging", () => {
    const canvas = Object.assign(new EventTarget(), {
        focus() {},
        style: {},
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 480 }),
        setPointerCapture: (id) => assert.equal(id, 1),
    });
    const game = new RevolutionGame(canvas, {});
    game.ui = { width: 640, images: new Map() };
    game.audio = { unlock() {} };
    game.show(Screen.PLAY);
    let ticks = 0;
    game.simulation = { advance: () => ticks++, skills: new Map() };
    setMaxListeners(16, game.lifecycle.signal);
    game.installInput();
    function pointer(type, button, buttons, x = 320, y = 240) {
        canvas.dispatchEvent(
            Object.assign(new Event(type), {
                pointerId: 1,
                isPrimary: true,
                clientX: x,
                clientY: y,
                button,
                buttons,
            }),
        );
    }
    pointer("pointerdown", 2, 2);
    assert.equal(game.drag, null);
    game.updateSimulation(0.01);
    assert.equal(ticks, 7);
    pointer("pointerup", 2, 0);
    game.updateSimulation(0.01);
    assert.equal(ticks, 8);

    pointer("pointerdown", 0, 1, 38, 348);
    pointer("pointermove", 2, 3);
    pointer("pointermove", 0, 2);
    assert.ok(game.fastForward);
    pointer("pointercancel", -1, 0);
    assert.ok(!game.fastForward);
    pointer("pointerdown", 2, 2);
    canvas.dispatchEvent(new Event("blur"));
    assert.ok(!game.fastForward);
    game.lifecycle.abort();
});

test("Revolution pinches focus on the midpoint without rotating or assigning a skill", () => {
    const canvas = Object.assign(new EventTarget(), {
        focus() {},
        style: {},
        clientHeight: 480,
        getBoundingClientRect: () => ({ left: 20, top: 50, width: 640, height: 480 }),
        setPointerCapture() {},
    });
    const game = new RevolutionGame(canvas, {});
    game.ui = { width: 640, images: new Map() };
    game.audio = { unlock() {} };
    game.show(Screen.PLAY);
    game.resetView();
    const assigned = [];
    game.simulation = { assign: (actor) => assigned.push(actor) };
    const walker = {};
    game.pickActor = () => walker;
    setMaxListeners(16, game.lifecycle.signal);
    game.installInput();
    function touch(type, id, x) {
        canvas.dispatchEvent(
            Object.assign(new Event(type), {
                pointerId: id,
                pointerType: "touch",
                isPrimary: id === 1,
                clientX: x,
                clientY: 180,
                button: type === "pointermove" ? -1 : 0,
                buttons: type === "pointerup" ? 0 : 1,
            }),
        );
    }
    touch("pointerdown", 1, 335);
    touch("pointerdown", 2, 435);
    touch("pointermove", 1, 332);
    assert.equal(game.camera.distance, VIEW_DISTANCE);
    touch("pointermove", 2, 465);
    assert.deepEqual(game.camera, { column: 95, height: 47.5, distance: VIEW_DISTANCE / 2 });
    touch("pointermove", 2, 462);
    assert.equal(game.camera.distance, VIEW_DISTANCE / 2);
    touch("pointermove", 1, 365);
    assert.deepEqual(game.camera, { column: 95, height: 0, distance: VIEW_DISTANCE });
    touch("pointerup", 2, 462);
    touch("pointermove", 1, 410);
    touch("pointerup", 1, 410);
    assert.equal(game.camera.column, 95);
    assert.deepEqual(assigned, []);

    touch("pointerdown", 1, 290);
    touch("pointerdown", 2, 390);
    touch("pointermove", 1, 260);
    touch("pointerup", 1, 260);
    touch("pointerup", 2, 390);
    assert.equal(game.camera.distance, VIEW_DISTANCE / 2);
    touch("pointerdown", 1, 290);
    touch("pointerdown", 2, 390);
    touch("pointermove", 2, 370);
    touch("pointercancel", 2, 370);
    touch("pointerup", 1, 290);
    assert.equal(game.camera.distance, VIEW_DISTANCE);
    assert.deepEqual(assigned, []);

    touch("pointerdown", 1, 320);
    touch("pointerup", 1, 320);
    assert.deepEqual(assigned, [walker]);
    game.pickActor = () => null;
    touch("pointerdown", 1, 320);
    touch("pointermove", 1, 350);
    touch("pointerup", 1, 350);
    assert.notEqual(game.camera.column, 95);
    game.lifecycle.abort();
});

test("Revolution handles trackpad pinches via Ctrl+wheel and Safari gestures", () => {
    const canvas = Object.assign(new EventTarget(), {
        style: {},
        getBoundingClientRect: () => ({ left: 20, top: 50, width: 640, height: 480 }),
    });
    const game = new RevolutionGame(canvas, {});
    game.show(Screen.PLAY);
    game.resetView();
    setMaxListeners(16, game.lifecycle.signal);
    game.installInput();
    function send(type, options = {}) {
        const event = Object.assign(new Event(type, { cancelable: true }), {
            clientX: 385,
            clientY: 180,
            ...options,
        });
        canvas.dispatchEvent(event);
        assert.equal(event.defaultPrevented, true);
    }
    const wheel = (deltaY) => send("wheel", { ctrlKey: true, deltaX: 5, deltaY, deltaMode: 0 });
    wheel(-1);
    assert.deepEqual(game.camera, { column: 95, height: 47.5, distance: VIEW_DISTANCE / 2 });
    wheel(1);
    assert.deepEqual(game.camera, { column: 95, height: 0, distance: VIEW_DISTANCE });

    game.resetView();
    send("gesturestart");
    send("gesturechange", { scale: 1.02 });
    assert.equal(game.camera.distance, VIEW_DISTANCE);
    send("gesturechange", { scale: 1.25 });
    assert.deepEqual(game.camera, { column: 95, height: 47.5, distance: VIEW_DISTANCE / 2 });
    wheel(1);
    assert.equal(game.camera.distance, VIEW_DISTANCE / 2);
    send("gesturechange", { scale: 1.1 });
    assert.equal(game.camera.distance, VIEW_DISTANCE);
    send("gestureend");
    send("gesturestart");
    send("gesturechange", { scale: 1.2 });
    send("gestureend");
    send("gesturestart");
    send("gesturechange", { scale: 0.85 });
    assert.equal(game.camera.distance, VIEW_DISTANCE);
    canvas.dispatchEvent(new Event("blur"));
    wheel(-1);
    assert.equal(game.camera.distance, VIEW_DISTANCE / 2);
    game.lifecycle.abort();
});

test("Revolution animates zoom for 300 ms while paused and crosses the cylinder seam", (t) => {
    // Use whole milliseconds so the midpoint and end frames are exactly representable.
    let now = 1000;
    t.mock.method(performance, "now", () => now);
    const canvas = {
        style: {},
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 480 }),
    };
    const game = new RevolutionGame(canvas, {});
    const views = [];
    let frame;
    globalThis.requestAnimationFrame = (draw) => {
        frame = (time) => {
            now = time;
            draw(time);
        };
        return 1;
    };
    t.after(() => delete globalThis.requestAnimationFrame);
    game.renderer = { draw: (view) => views.push({ ...view }) };
    game.audio = { updatePositions() {} };
    game.ui = { drawGameplay() {} };
    game.resetView();
    game.camera.column = COLUMNS - 10;
    game.paused = true;
    game.show(Screen.PLAY);
    game.setZoom(true, { x: 410, y: 130 });
    const start = game.zoom.start;
    frame(start);
    assert.deepEqual(views.at(-1), { column: COLUMNS - 10, height: 0, distance: VIEW_DISTANCE });
    frame(start + 150);
    assert.equal(views.at(-1).column, 5);
    assert.equal(views.at(-1).height, 23.75);
    assert.ok(Math.abs(views.at(-1).distance - VIEW_DISTANCE * 0.75) < 1e-8);
    game.setZoom(true);
    assert.equal(game.zoom.start, start);
    frame(start + 300);
    assert.deepEqual(views.at(-1), { column: 20, height: 47.5, distance: VIEW_DISTANCE / 2 });
    assert.equal(game.frame, null);
    game.setZoom(false);
    const out = game.zoom.start;
    frame(out + 75);
    assert.ok(views.at(-1).distance > VIEW_DISTANCE / 2);
    assert.ok(views.at(-1).distance < VIEW_DISTANCE * 0.75);
    frame(out + 300);
    assert.deepEqual(views.at(-1), { column: 20, height: 0, distance: VIEW_DISTANCE });
    assert.equal(game.frame, null);
});

test("Revolution reverses a zoom from the visible camera and resets it on Home", () => {
    const game = new RevolutionGame({}, {});
    game.resetView();
    game.setZoom(true);
    game.advanceZoom(game.zoom.start + 120);
    const halfway = { ...game.view };
    game.setZoom(false);
    assert.deepEqual(game.view, halfway);
    game.advanceZoom(game.zoom.start + 150);
    assert.ok(game.view.distance > halfway.distance && game.view.distance < VIEW_DISTANCE);
    assert.ok(game.view.height < halfway.height);
    game.resetView();
    assert.equal(game.zoom, null);
    assert.deepEqual(game.view, { column: 80, height: 0, distance: VIEW_DISTANCE });
});

test("Revolution limits vertical movement to the original 2x view", () => {
    for (const [width, height] of [
        [640, 480],
        [1920, 1440],
        [2560, 1440],
    ]) {
        const rect = { left: 20, top: 50, width, height };
        const canvas = { getBoundingClientRect: () => rect };
        const game = new RevolutionGame(canvas, {});
        game.resetView();
        game.move(3, 10);
        assert.deepEqual(game.camera, { column: 83, height: 0, distance: 377.516 });
        game.setZoom(true);
        assert.deepEqual(game.camera, { column: 83, height: 18.5, distance: 188.758 });
        game.move(0, 100);
        assert.equal(game.camera.height, 47.5);
        game.setZoom(true);
        assert.equal(game.camera.height, 47.5);
        game.move(0, -100);
        assert.equal(game.camera.height, -10.5);
        game.setZoom(false);
        assert.deepEqual(game.camera, { column: 83, height: 0, distance: 377.516 });

        // Zoom focus is relative to the canvas, including any surrounding bars.
        const x = rect.left + width / 2;
        game.setZoom(true, { x: x + (height * 45) / 480, y: rect.top + (height * 130) / 480 });
        assert.deepEqual(game.camera, { column: 98, height: 47.5, distance: 188.758 });
        game.setZoom(false);
        game.setZoom(true, { x: x + 1, y: rect.top + height });
        assert.deepEqual(game.camera, { column: 98, height: -10.5, distance: 188.758 });
        game.resetView();
        assert.deepEqual(game.camera, { column: 80, height: 0, distance: 377.516 });
    }
});

test("Revolution shifts only the inner cylinder texture down by four texels", () => {
    const cells = new Uint32Array(COLUMNS * ROWS);
    cells[0] = SOLID | GATE;
    const vertices = new Float64Array(7 * 32 * 6);
    const { positions } = cylinderMesh({ vertices, cells });
    const layerSize = (COLUMNS + 1) * (ROWS + 1);
    for (let y = 0; y <= ROWS; y++) {
        const row = (y * ATLAS_HEIGHT) / ROWS;
        const textureRow = (layer) => {
            const index = layer * layerSize + y * (COLUMNS + 1);
            return Math.round(positions[index * 5 + 4] * ATLAS_HEIGHT);
        };
        assert.equal(textureRow(0), row + 4);
        assert.equal(textureRow(1), row);
        assert.equal(textureRow(2), row);
    }
});

test("Revolution wall UVs sample the exposed edge of the solid span", () => {
    const cells = new Uint32Array(COLUMNS * ROWS);
    for (let y = 32; y < 48; y++) cells.fill(SOLID, y * COLUMNS + 64, y * COLUMNS + 68);
    const vertices = new Float64Array(7 * 32 * 6);
    const { positions } = cylinderMesh({ vertices, cells });
    const { data, batches } = cylinderWalls(cells, positions);
    assert.deepEqual(batches, [
        { count: 6, brightness: 0.85 },
        { count: 6, brightness: 0.65 },
        { count: 12, brightness: 1 },
    ]);
    const texel = (i) => [
        Math.round(data[i * 5 + 3] * ATLAS_WIDTH * 4) / 4,
        Math.round(data[i * 5 + 4] * ATLAS_HEIGHT * 4) / 4,
    ];
    assert.deepEqual(texel(0), [256.25, 128.25]);
    assert.deepEqual(texel(1), [256.25, 191.75]);
    assert.deepEqual(texel(2), texel(1));
    assert.deepEqual(texel(6), [271.75, 128.25]);
    assert.deepEqual(texel(18), [256.25, 189.25]);
    assert.deepEqual(texel(19), [271.75, 189.25]);
    assert.deepEqual(texel(20), texel(19));
});

test("Revolution moving walls keep their texture at the cylinder seam", () => {
    const cells = new Uint32Array(COLUMNS * ROWS);
    cells[COLUMNS - 1] = SOLID | GATE;
    const vertices = new Float64Array(7 * 32 * 6);
    for (let i = 5; i < vertices.length; i += 6) vertices[i] = 10;
    const { positions } = cylinderMesh({ vertices, cells });
    const moving = positions.slice();
    moveGateVertices(moving, positions, {
        left: COLUMNS - 1,
        right: COLUMNS,
        bottom: 0,
        top: 1,
        position: 0.5,
        target: 1,
    });
    const { data } = cylinderWalls(cells, moving);
    const outer = 8 * 5;
    assert.equal(data[outer + 2], 7.5);
    assert.equal(data[outer + 3] * ATLAS_WIDTH, ATLAS_WIDTH - 0.25);
    cells[0] = SOLID;
    assert.equal(cylinderWalls(cells, positions).batches[1].count, 6);
});

test("Revolution gates retract independently of neighboring platform corners", () => {
    const cells = new Uint32Array(COLUMNS * ROWS);
    const y = ROWS - 2;
    cells[y * COLUMNS] = SOLID;
    const gate = { left: 1, right: 2, bottom: y, top: y + 1, open: true, position: 0.5, target: 1 };
    const visible = visibleTerrain({ cells, gates: [gate] });
    assert.equal(cells[y * COLUMNS + 1], 0);
    assert.equal(visible[y * COLUMNS + 1], SOLID | GATE);
    const vertices = new Float64Array(7 * 32 * 6);
    for (let i = 5; i < vertices.length; i += 6) vertices[i] = 10;
    const { positions, indices } = cylinderMesh({ vertices, cells: visible });
    const moving = positions.slice();
    moveGateVertices(moving, positions, gate);
    // The right corner of the platform and left corner of the gate share a grid point.
    assert.equal(moving[indices[1] * 5 + 2], 10);
    assert.equal(moving[indices[6] * 5 + 2], 7.5);
    const { data, batches } = cylinderWalls(visible, moving);
    assert.equal(batches[1].count, 12);
    assert.equal(data[(batches[0].count + 2) * 5 + 2], 10);
});

test("Revolution reads previous saves and backups but writes only the current key", () => {
    const oldKey = "js-lemmings.progress.revolution-2000";
    const key = "js-lemmings.progress.revolution";
    const saved = { version: 1, best: { 3: 7 }, endingPlayed: true };
    const values = new Map([[oldKey, JSON.stringify(saved)]]);
    const storage = { getItem: (k) => values.get(k), setItem: (k, v) => values.set(k, v) };
    assert.deepEqual(readRescues(config.id, storage), saved.best);
    assert.deepEqual(JSON.parse(exportSaves(storage)), { [key]: saved });
    recordRescue(config.id, 4, 9, storage);
    assert.deepEqual(JSON.parse(values.get(key)), { ...saved, best: { 3: 7, 4: 9 } });
    assert.equal(values.get(oldKey), JSON.stringify(saved));
    resetRescues(config.id, storage);
    assert.deepEqual(readRescues(config.id, storage), {});
    values.clear();
    importSaves(JSON.stringify({ [oldKey]: saved }), storage);
    assert.deepEqual(JSON.parse(values.get(key)), saved);
    assert.ok(!values.has(oldKey));
});

test("Revolution stores best rescues and validates imported results", () => {
    const values = new Map();
    const storage = { getItem: (k) => values.get(k), setItem: (k, v) => values.set(k, v) };
    recordRescue(config.id, 1, 4, storage);
    recordRescue(config.id, 1, 2, storage);
    const file = exportSaves(storage);
    values.clear();
    importSaves(file, storage);
    assert.deepEqual(JSON.parse(values.get("js-lemmings.progress.revolution")), {
        version: 1,
        best: { 1: 4 },
    });
    assert.throws(() => importSaves(file.replace('"1":4', '"102":4'), storage));
});

const load = async (path) => readFile(new URL(path, config.assetsURL));
const skip = !existsSync(new URL("levelmap.dat", config.assetsURL));
test("Revolution tutorial skills affect the outcome on original level data", { skip }, async () => {
    const levels = readLevelMap(await load("levelmap.dat"));
    const actors = readActors(gunzipSync(await load("lemmings.gz")));
    assert.equal(levels.length, 102);
    assert.equal(actors.animations.walk.frames.length, 12);
    for (const level of levels.slice(0, 2)) {
        const world = readLevel(gunzipSync(await load(level.id + ".gz")), level.id);
        for (const y of [0, 32, 55, 96])
            assert.deepEqual(
                gridPoint(world.vertices, 0, y, 1),
                gridPoint(world.vertices, 256, y, 1),
            );
        const withoutSkill = new Simulation(level, world, new Map([[0, actors]]));
        withoutSkill.advance(level.seconds + 10);
        assert.equal(withoutSkill.saved, 0);
        assert.equal(withoutSkill.finished, true);
        for (const dt of [0.25, 1 / 60]) {
            const sim = new Simulation(level, world, new Map([[0, actors]]));
            sim.advance(sim.hatches[0].firstRelease + 0.01);
            const first = sim.lemmings[0];
            assert.ok(sim.assign(first));
            assert.equal(sim.assign(first), false);
            assert.equal(sim.stock, 9);
            for (let i = 0; i < 100 / dt; i++) sim.advance(dt);
            assert.equal(sim.released, 10);
            assert.equal(sim.saved, 1);
            assert.ok(!sim.lemmings.includes(first));
        }
    }
});

function bombOnSeam() {
    const cells = new Uint32Array(256 * 96);
    cells.fill(1, 0, 11 * 256);
    cells[10 * 256 + 1] = 3;
    const gameplay = {
        hatches: [{ species: 0, x: 231, y: 12, direction: 1, count: 1, rate: 1 }],
        exits: [{ x: 11, y: 12, depth: 1.5, left: 10, right: 12, bottom: 3, top: 6, species: 0 }],
        inventory: [0, 0, 1, 0, 0, 0, 0, 0],
    };
    return new Simulation(
        { seconds: 30 },
        { cells, gameplay },
        new Map([
            [
                0,
                {
                    intervals: new DataView(new ArrayBuffer(8)),
                    animations: { explode: { duration: 1 } },
                },
            ],
        ]),
    );
}

test("Revolution bomb countdown, animation and wrapped blast are independent of frame rate", () => {
    let expected;
    for (const dt of [0.25, 1 / 60, 1 / 144, 6]) {
        const sim = bombOnSeam();
        sim.advance(1.35);
        const actor = sim.lemmings[0];
        assert.ok(sim.assign(actor));
        const advance = (time) => {
            while (time > 1e-8) {
                sim.advance(Math.min(dt, time));
                time -= dt;
            }
        };
        advance(5);
        assert.equal(actor.action, "explode");
        assert.equal(sim.terrainRevision, 0);
        assert.equal(actor.y, 11);
        advance(0.99);
        assert.equal(actor.y, 11);
        assert.equal(sim.cell(255, 10), 1);
        advance(0.01);
        assert.equal(sim.terrainRevision, 1);
        assert.equal(sim.particles.filter((p) => p.clip === null).length, 100);
        assert.equal(sim.particles.filter((p) => p.clip !== null).length, 6);
        assert.equal(sim.cell(255, 10), 0);
        assert.equal(sim.cell(0, 10), 0);
        assert.equal(sim.cell(1, 10), 3);
        assert.equal(sim.cell(3, 10), 1);
        assert.equal(sim.cell(255, 6), 1);
        assert.ok(sim.finished);
        if (expected) assert.deepEqual(sim.cells, expected);
        expected = sim.cells;
    }
});

test(
    "Revolution entrance doors animate independently in the original A3D model",
    { skip },
    async () => {
        const world = readLevel(gunzipSync(await load("mm_bomb.gz")), "mm_bomb");
        const [entrance, exit] = world.gameplay.models;
        const doors = entrance.parts.filter((part) => part.tracks?.[0]);
        assert.deepEqual(
            doors.map((part) => part.tracks[0].length),
            [70, 70],
        );
        const [left, right] = doors.map((part) => partTransform(part, 3));
        assert.ok(left[1] < -0.99 && right[1] > 0.99);
        assert.equal(exit.parts[0].mesh.batches.length, 21);
        assert.equal(exit.transform[10], 16);
    },
);

test("Revolution terrain tutorials can be solved at different render rates", { skip }, async () => {
    const levels = readLevelMap(await load("levelmap.dat"));
    const actors = readActors(gunzipSync(await load("lemmings.gz")));
    // Click the first unassigned walker at each time after the entrance animation.
    for (const [index, skill, times, saved] of [
        [2, "Bomb", [2.08, 11.2, 18.55], 17],
        [4, "Build", [17, 45.3], 20],
    ]) {
        const level = levels[index];
        const world = readLevel(gunzipSync(await load(level.id + ".gz")), level.id);
        const initial = world.cells.slice();
        for (const model of world.gameplay.models)
            for (const { mesh } of model.parts)
                for (const { texture } of mesh.batches) assert.ok(actors.textures.has(texture));
        let expected;
        for (const dt of [1 / 60, 0.25, level.seconds]) {
            const sim = new Simulation(level, world, new Map([[0, actors]]));
            assert.equal(sim.skill, skill);
            const advanceTo = (time) => {
                while (!sim.finished && time - sim.elapsed > 1e-8)
                    sim.advance(Math.min(dt, time - sim.elapsed));
            };
            for (const time of times) {
                advanceTo(sim.hatches[0].openingDuration + time);
                const actor = sim.lemmings.find(
                    (actor) => actor.action === "walk" && !actor.countdown,
                );
                assert.ok(sim.assign(actor), level.title);
                assert.equal(sim.assign(actor), false);
            }
            advanceTo(level.seconds);
            assert.ok(sim.finished);
            assert.equal(sim.saved, saved, level.title);
            assert.ok(sim.saved >= level.required);
            assert.deepEqual(world.cells, initial);
            if (expected) assert.deepEqual(sim.cells, expected, level.title);
            expected = sim.cells;
        }
    }
});

async function loadStage(number) {
    const level = readLevelMap(await load("levelmap.dat"))[number - 1];
    const world = readLevel(gunzipSync(await load(level.id + ".gz")), level.id);
    const actors = new Map();
    for (const { species } of [...world.gameplay.hatches, ...world.gameplay.enemies]) {
        if (actors.has(species)) continue;
        actors.set(species, readActors(gunzipSync(await load(actorFiles[species])), species));
    }
    return [level, world, actors];
}

test(
    "Revolution entry cues use frame time across fast-forward, pause and restart",
    { skip },
    async () => {
        const [level, world, actors] = await loadStage(1);
        const game = new RevolutionGame({ style: {} }, {});
        const cues = [];
        Object.assign(game, { index: 0, levels: [level], world, actors });
        game.audio = {
            setStage() {},
            track(number, paused) {
                assert.ok(paused);
            },
            pauseMusic(paused) {
                cues.push(paused ? "pause" : "music");
            },
            effect(name) {
                if (name === "letsgo") cues.push(name);
            },
        };
        game.restart();
        game.keyFast = true;
        for (let i = 0; i < 10; i++) game.updateSimulation(0.1);
        assert.ok(game.simulation.released > 0);
        game.keyFast = false;
        game.togglePause();
        for (let i = 0; i < 50; i++) game.updateSimulation(0.1);
        game.togglePause();
        assert.deepEqual(cues, []);
        for (let i = 0; i < 21; i++) game.updateSimulation(0.1);
        assert.deepEqual(cues, ["letsgo"]);
        for (let i = 0; i < 15; i++) game.updateSimulation(0.1);
        assert.deepEqual(cues, ["letsgo", "music"]);
        game.restart();
        assert.equal(game.entryTime, 0);
        assert.equal(game.camera.column, world.gameplay.initialColumn);
        assert.equal(game.view.distance, VIEW_DISTANCE + 350);
    },
);

test("Revolution closes the branch at the top of Let's Play Catch", { skip }, async () => {
    const [, world] = await loadStage(99);
    const { positions } = cylinderMesh(world);
    const { data, batches } = cylinderWalls(world.cells, positions);
    const horizontal = data.length - batches[2].count * 5;
    const spans = [];
    // The branch crosses the sector boundary at column 104.
    for (let i = horizontal; i < data.length; i += 6 * 5) {
        if (data[i + 1] !== ROWS) continue;
        const start = Math.round(data[i + 3] * COLUMNS);
        const end = Math.round(data[i + 8] * COLUMNS);
        spans.push([start, end]);
        const point = (column, layer) =>
            new Float32Array(gridPoint(world.vertices, column, ROWS, layer));
        assert.deepEqual(data.slice(i, i + 3), point(start, 0));
        assert.deepEqual(data.slice(i + 10, i + 13), point(end, 1));
    }
    assert.deepEqual(spans, [
        [99, 104],
        [104, 108],
    ]);
});

test("Revolution release rate changes keep the current countdown intact", { skip }, async () => {
    const sim = new Simulation(...(await loadStage(1)));
    const [hatch] = sim.hatches;
    sim.advance(hatch.firstRelease + 0.01);
    const next = hatch.nextRelease;
    sim.changeRate(hatch, 100);
    assert.equal(hatch.rate, 50);
    assert.equal(hatch.nextRelease, next);
    const interval = hatch.interval;
    sim.advance(next - sim.elapsed + 0.001);
    assert.equal(hatch.released, 2);
    assert.equal(hatch.nextRelease, next + interval);
    sim.changeRate(hatch, -100);
    assert.equal(hatch.rate, 1);
    assert.ok(hatch.interval > interval);
});

test("Revolution water surfaces and collisions follow the linked levers", { skip }, async () => {
    const [level, world, actors] = await loadStage(9);
    const sim = new Simulation(level, world, actors);
    const wet = () => sim.water.filter((section) => sim.cell(section.left, section.bottom) & WATER);
    assert.equal(sim.water.length, 19);
    assert.equal(wet().length, 3);
    const mesh = waterMesh(sim.water, 0);
    assert.equal(mesh.length, 3 * 12 * 6);
    assert.ok(mesh.every(Number.isFinite));
    assert.notDeepEqual(waterMesh(sim.water, 0.5), mesh);
    const pull = (index) => {
        const { left, bottom, direction } = sim.levers[index];
        checkSwitches(sim, { x: left, y: bottom, direction: -direction });
    };
    pull(3);
    sim.advance(0.75);
    assert.equal(wet().length, 9);
    const filling = wet().filter((section) => section.depth < section.target);
    assert.equal(filling.length, 6);
    const depth = filling[0].depth;
    sim.advance(1);
    assert.ok(Math.abs(filling[0].depth - depth - 2) < 1e-8);
    pull(2);
    sim.hatches = [];
    sim.advance(80);
    assert.equal(wet().length, 11);
    assert.ok(wet().every((section) => section.depth === section.maxDepth));
    assert.deepEqual(
        sim.levers.map((l) => l.direction),
        [-1, 1, -1, 1],
    );
    const reset = new Simulation(level, world, actors);
    assert.deepEqual(waterMesh(reset.water, 0), mesh);
    assert.deepEqual(
        reset.levers.map((l) => l.direction),
        [-1, 1, 1, -1],
    );
});

test(
    "Revolution releases from both hatches and retains both permanent skills",
    { skip },
    async () => {
        const sim = new Simulation(...(await loadStage(13)));
        const [a, b] = sim.hatches;
        assert.notEqual(a.interval, b.interval);
        sim.advance(sim.hatches[0].firstRelease + 0.01);
        assert.equal(sim.released, 2);
        assert.equal(sim.selectSkill("Dig"), false);
        while (!sim.finished) {
            for (const actor of sim.lemmings) {
                if (actor.climber) continue;
                for (const skill of ["Climb", "Float"]) {
                    assert.ok(sim.selectSkill(skill));
                    assert.ok(sim.assign(actor));
                    assert.equal(sim.assign(actor), false);
                }
                assert.ok(actor.climber && actor.floater);
            }
            sim.advance(0.25);
        }
        assert.equal(sim.saved, 10);
        assert.deepEqual([...sim.skills.values()], [0, 0]);
    },
);

test("Revolution normal lemmings sink to the bottom of the pool", { skip }, async () => {
    const sim = new Simulation(...(await loadStage(4)));
    sim.advance(sim.hatches[0].firstRelease + 12.15);
    const first = sim.lemmings[0];
    // Start just above the water. A long drop triggers Impact26 before drowning.
    first.y = 26;
    first.fallen = 0;
    sim.advance(0.6);
    assert.equal(first.action, "drown");
    assert.equal(sim.assign(first), false);
    const height = first.y;
    sim.advance(0.5);
    assert.ok(Math.abs(first.y - height + 5) < 1e-8);
    sim.advance(1);
    assert.ok(!sim.lemmings.includes(first));
});

test(
    "Revolution pressure pads drain only their linked sections and reset on restart",
    { skip },
    async () => {
        const stage = await loadStage(15);
        const sim = new Simulation(...stage);
        const pad = sim.pads[0];
        assert.equal(pad.links.length, 5);
        assert.ok(sim.water.every((s) => sim.cell(s.left, s.bottom) & WATER));
        checkSwitches(sim, { x: pad.left, y: pad.bottom });
        assert.ok(pad.pressed);
        assert.ok(sim.water.every((s) => s.target === 0));
        sim.advance(1);
        assert.equal(sim.water[0].depth, 8.5);
        sim.advance(5);
        assert.ok(sim.water.every((s) => !(sim.cell(s.left, s.bottom) & WATER)));
        const restart = new Simulation(...stage);
        assert.equal(restart.pads[0].pressed, false);
        assert.ok(restart.water.every((s) => s.depth === s.maxDepth));
    },
);

test(
    "Revolution traps use their local hit boxes and original attack duration",
    { skip },
    async () => {
        const [level, world, actors] = await loadStage(15);
        const sim = new Simulation(level, world, actors);
        const trap = sim.traps[0];
        const model = world.gameplay.models.find((m) => m.trap === 0);
        assert.equal(model.clips[trap.attackClip].name, "attack");
        assert.ok(Math.abs(trap.duration - 35 / 30) < 1e-6);
        const walker = (x, y) => ({ x, y, depth: 0.5, species: 0, gravity: 1 });
        const a = walker(109, 9),
            b = walker(110, 9),
            c = walker(124, 16);
        const outside = { ...b, depth: 1.01 };
        b.depth = 0;
        c.depth = 1;
        sim.lemmings = [a, b, c, outside];
        checkTraps(sim);
        assert.ok(!a.removed && b.removed && c.removed && !outside.removed);
        assert.equal(sim.particles.length, 32);
        assert.equal(sim.particles.filter((p) => p.clip !== null).length, 12);
        for (const particle of sim.particles) {
            const { x, y, depth } = particle;
            assert.equal(y, x === b.x ? b.y : c.y);
            const launch = { ...particle, vx: 0, vy: 0, vz: 0, age: 1 };
            const expected = cylinderPoint(world.vertices, x, y + 4, depth + 1);
            expected[1] += particleHeight(launch);
            const actual = impactPosition(world.vertices, launch);
            assert.ok(actual.every((v, i) => Math.abs(v - expected[i]) < 1e-8));
        }
        a.x = 111;
        checkTraps(sim);
        assert.ok(!a.removed);
        sim.elapsed = trap.readyAt;
        checkTraps(sim);
        assert.ok(a.removed);
        const roller = new Simulation(...(await loadStage(20)));
        assert.equal(roller.traps[0].duration, 0);
        assert.deepEqual(roller.traps[0].boxes, [
            { left: 153, bottom: 49, right: 159, top: 57, inner: 0, outer: 1 },
        ]);
    },
);

test(
    "Revolution mixed hatches use separate sprites and species-specific balloons",
    { skip },
    async () => {
        const sim = new Simulation(...(await loadStage(19)));
        sim.advance(sim.hatches[0].firstRelease + 0.01);
        assert.equal(sim.actors.size, 2);
        assert.deepEqual(
            sim.lemmings.map((a) => a.species),
            [1, 0],
        );
        const [water, normal] = sim.lemmings;
        const exit = sim.exits[0];
        for (const actor of [normal, water]) {
            actor.x = exit.left;
            actor.y = exit.bottom;
            sim.onBoundary(actor);
        }
        assert.ok(!normal.boarding && water.boarding);
        assert.equal(sim.assign(water), false);
        sim.advance(0.5);
        assert.ok(water.y > exit.bottom && water.depth > 0.5);
        assert.equal(sim.saved, 0);
        sim.advance(0.5);
        assert.ok(water.removed);
        assert.equal(sim.saved, 1);
        const shared = new Simulation(...(await loadStage(30)));
        shared.advance(shared.hatches[0].firstRelease + 0.01);
        for (const actor of shared.lemmings) {
            actor.x = shared.exits[0].left;
            actor.y = shared.exits[0].bottom;
            shared.onBoundary(actor);
        }
        assert.equal(shared.saved, 0);
        shared.advance(1);
        assert.equal(shared.saved, 2);
    },
);

test("Revolution acid drains more slowly and cannot support water lemmings", { skip }, async () => {
    const sim = new Simulation(...(await loadStage(22)));
    const pool = sim.water[0],
        lever = sim.levers[0];
    assert.ok(sim.cell(pool.left, pool.bottom) & ACID);
    checkSwitches(sim, { x: lever.left, y: lever.bottom, direction: 1 });
    sim.advance(1);
    assert.equal(pool.depth, pool.maxDepth - 1);
    sim.advance(25);
    assert.equal(sim.cell(pool.left, pool.bottom) & ACID, 0);
    const mixed = new Simulation(...(await loadStage(23)));
    const acid = mixed.water.find((s) => s.acid);
    const actor = { species: WATER_LEMMING, y: acid.bottom + 2 };
    mixed.enterWater(actor, acid.left);
    assert.equal(actor.action, "drown");
});

test(
    "Revolution gates change collision at the end of their travel in either direction",
    { skip },
    async () => {
        const sim = new Simulation(...(await loadStage(25)));
        const gate = sim.gates[0],
            lever = sim.levers[0];
        const flags = () => sim.cell(gate.left, gate.bottom) & (SOLID | GATE | STEEL);
        assert.equal(flags(), SOLID | GATE | STEEL);
        checkSwitches(sim, { x: lever.left, y: lever.bottom, direction: 1 });
        sim.advance(1 / 6);
        assert.equal(gate.position, 0.5);
        assert.ok(flags());
        sim.advance(1 / 6);
        assert.equal(flags(), 0);
        sim.advance(1);
        checkSwitches(sim, { x: lever.left, y: lever.bottom, direction: -1 });
        sim.advance(1 / 6);
        assert.equal(flags(), 0);
        sim.advance(1 / 6);
        assert.equal(flags(), SOLID | GATE | STEEL);
    },
);

test("Revolution sorts transparent objects as the camera turns, keeping children together", () => {
    const near = { index: 0, origin: [0, 0, 10], sortBias: 0 };
    const far = { index: 1, origin: [0, 0, -10], sortBias: 0 };
    const child = { index: 2, parent: far };
    const biased = { index: 3, origin: [0, 0, 5], sortBias: 16 };
    const parts = [near, far, child, biased];
    sortOverlay(parts, 0, 0);
    assert.deepEqual(parts, [biased, far, child, near]);
    sortOverlay(parts, Math.PI, 0);
    assert.deepEqual(parts, [biased, near, far, child]);
    sortOverlay(parts, 0, 0);
    assert.deepEqual(parts, [biased, far, child, near]);
});

test(
    "Revolution cuts out the crab eye corners without removing the dark pupil",
    { skip },
    async () => {
        const [, world, actors] = await loadStage(15);
        const crab = world.gameplay.models.find((model) => model.path === "Crab.a3d");
        const eyes = crab.parts.filter((p) => p.label.endsWith("eye"));
        assert.equal(eyes.length, 2);
        for (const eye of eyes) {
            const [batch] = eye.mesh.batches;
            assert.equal(batch.blend, Blend.OPAQUE);
            const { width, height, pixels } = actors.get(0).textures.get(batch.texture);
            assert.deepEqual([width, height], [16, 16]);
            const alpha = pixels.filter((_, index) => index % 4 === 3);
            assert.equal(alpha.filter((value) => value === 0).length, 84);
            assert.equal(alpha[0], 0);
            assert.equal(alpha[7 * width + 10], 255);
        }
    },
);

test("Revolution aligns the bridge fence alpha mask with the iron bars", { skip }, async () => {
    const { textures } = readSceneryAssets(gunzipSync(await load("scenery.gz")));
    const { width, pixels } = textures.get("models/bg_tree04/^bridge_fence");
    const pixel = (x, y) => {
        const offset = (y * width + x) * 4;
        return [...pixels.subarray(offset, offset + 4)];
    };
    // Two adjacent features in the lower half of the atlas used by level 27.
    assert.deepEqual(pixel(20, 48), [8, 9, 10, 255]);
    assert.deepEqual(pixel(28, 48), [93, 107, 114, 0]);
    assert.equal(pixel(8, 83)[3], 37);
});

test("Revolution mine waterfalls and light shafts face the cylinder", { skip }, async () => {
    const [, world] = await loadStage(64);
    const overlay = world.scenery[1];
    for (const [prefix, vertices] of [
        ["transWaterFall_", 6],
        ["transLightShaft_", 3],
    ]) {
        const planes = overlay.parts.filter(({ label }) => label.startsWith(prefix));
        assert.equal(planes.length, 3);
        for (const { mesh } of planes) {
            assert.ok(mesh.singleFace);
            const [{ data }] = mesh.batches;
            assert.equal(data.length, vertices * MODEL_VERTEX_SIZE);
            // The camera projection flips X, so the triangle winding points outwards.
            const point = (index) => {
                const [x, y, z] = data.subarray(index * MODEL_VERTEX_SIZE);
                const m = mesh.transform;
                return [0, 1, 2].map((i) => m[i] * x + m[i + 3] * y + m[i + 6] * z + m[i + 9]);
            };
            const a = point(0);
            const [bx, by, bz] = point(1).map((v, i) => v - a[i]);
            const [cx, cy, cz] = point(2).map((v, i) => v - a[i]);
            assert.ok((by * cz - bz * cy) * a[0] + (bx * cy - by * cx) * a[2] > 0);
        }
    }
});

test("Revolution places level 90 lamp halos in front of the lanterns", { skip }, async () => {
    const [, world] = await loadStage(90);
    const halos = world.scenery[1].parts.filter(({ label }) =>
        label.startsWith("sprite_Light02_additive"),
    );
    assert.equal(halos.length, 12);
    // The full sprite width is stored in the level, before the texture name.
    const halfWidth = Math.fround(19.805973768234253 / 2);
    for (const { mesh } of halos) {
        const [batch] = mesh.batches;
        assert.ok(mesh.billboard);
        assert.equal(batch.blend, Blend.ADDITIVE);
        assert.equal(batch.texture, "models/bg_tree04/light02");
        for (let i = 0; i < batch.data.length; i += MODEL_VERTEX_SIZE) {
            const [x, y, z, u, v] = batch.data.subarray(i, i + 5);
            assert.equal(x, (2 * u - 1) * halfWidth);
            assert.equal(y, (2 * v - 1) * halfWidth);
            assert.equal(z, -halfWidth);
        }
    }
});

test("Revolution scenery separates opaque props from water and fire", { skip }, async () => {
    const [, sand] = await loadStage(1);
    const [, mine] = await loadStage(11);
    const batches = (layer, name) =>
        layer.parts
            .flatMap(({ mesh }) => mesh.batches)
            .filter(({ texture }) => texture.split("/").at(-1) === name);
    const hose = batches(sand.scenery[0], "hose");
    assert.ok(hose.length && hose.every((b) => b.blend === Blend.OPAQUE));
    const moat = batches(sand.scenery[1], "~water1");
    assert.equal(moat.length, 4);
    for (const { blend, data } of moat) {
        assert.equal(blend, Blend.ALPHA);
        for (let i = MODEL_VERTEX_SIZE - 1; i < data.length; i += MODEL_VERTEX_SIZE)
            assert.ok(Math.abs(data[i] - 0.3) < 1e-6);
    }
    const braziers = batches(mine.scenery[0], "_firebraize01");
    assert.equal(braziers.length, 19);
    assert.ok(braziers.every((b) => b.blend === Blend.OPAQUE));
    const shaft = mine.scenery[1].parts.find((part) => part.label === "transLightShaft_01_");
    assert.ok(Math.abs(shaft.sortBias - 64.513944) < 1e-6);
    const flames = batches(mine.scenery[1], "fire");
    assert.equal(flames.length, braziers.length);
    assert.ok(flames.every((b) => b.blend === Blend.ADDITIVE));
    // Animated flames have a separate height, unlike the square lamp halos.
    const [x, y, z] = flames[0].data;
    assert.ok(Math.abs(2 * x + 8.463) < 0.001);
    assert.ok(Math.abs(2 * y + 15.763) < 0.001);
    assert.equal(z, x);
});

test("Revolution campaign resources resolve for all 102 levels", { skip }, async () => {
    const levels = readLevelMap(await load("levelmap.dat"));
    const banks = new Map([
        [0, readActors(gunzipSync(await load("lemmings.gz")))],
        [WATER_LEMMING, readActors(gunzipSync(await load("lemmings-water.gz")), WATER_LEMMING)],
        [ACID_LEMMING, readActors(gunzipSync(await load("lemmings-acid.gz")), ACID_LEMMING)],
        [WEASEL, readActors(gunzipSync(await load("rats.gz")), WEASEL)],
    ]);
    const scenery = readSceneryAssets(gunzipSync(await load("scenery.gz")));
    const themes = new Set();
    let schools = 0,
        fish = 0;
    assert.equal(levels.length, 102);
    for (const level of levels) {
        const { id } = level;
        const world = readLevel(gunzipSync(await load(id + ".gz")), id);
        const { gameplay, cells } = world;
        const second = ["vh04_jc1", "vh01_jc1", "vh12_kf1", "vh19_jc", "vh21_jc", "mm_h_001"];
        assert.equal(
            gameplay.initialColumn,
            gameplay.hatches[Number(second.includes(id))].position.x,
            id,
        );
        assert.equal(world.scenery.length, 2);
        const [solid, overlay] = world.scenery;
        assert.ok(
            solid.parts.some((part) => /^top/i.test(part.label)),
            id,
        );
        assert.ok(
            solid.parts.some((part) => /^base/i.test(part.label)),
            id,
        );
        assert.ok(overlay.parts.length > 0, id);
        for (const part of overlay.parts) {
            assert.ok(Number.isFinite(part.sortBias), id);
            if (part.parent === -1) assert.ok(!part.tracks, id);
        }
        schools += gameplay.schools.length;
        const swimmers = gameplay.schools.flatMap((s) => s.models);
        fish += swimmers.length;
        for (const m of [...world.scenery, ...swimmers]) {
            for (const { mesh } of m.parts) {
                for (const { texture } of mesh.batches) {
                    assert.ok(
                        scenery.textures.has(texture) || scenery.effects.has(texture),
                        id + " " + texture,
                    );
                    if (texture.startsWith("models/bg_")) themes.add(texture.split("/")[1]);
                }
            }
        }
        for (const m of [...world.scenery, ...gameplay.models]) {
            for (const { mesh } of m.parts) {
                for (const { blend, data } of mesh.batches) {
                    assert.ok(Object.values(Blend).includes(blend), id);
                    assert.equal(data.length % (3 * MODEL_VERTEX_SIZE), 0);
                }
            }
            for (const clip of m.clips) {
                for (const track of clip.materials) {
                    assert.ok(track.keys.length > 0);
                    assert.ok(
                        track.references.every((ref) => ref >= 0 && ref <= m.parts.length),
                        id + " " + m.path,
                    );
                    assert.ok(materialOffset(track.keys, clip.duration / 2).every(Number.isFinite));
                }
                for (const rotation of clip.rotations)
                    assert.ok(m.parts[rotation.node], id + " " + m.path);
            }
        }
        for (const section of gameplay.water)
            assert.ok(scenery.textures.has(section.glow), id + " " + section.glow);
        const { models, hatches, levers, pads, water, gates } = gameplay;
        const species = new Set([...hatches, ...gameplay.enemies].map((h) => h.species));
        const actors = new Map([...species].map((kind) => [kind, banks.get(kind)]));
        for (const bank of actors.values()) assert.ok(bank, id);
        for (const model of models) {
            for (const { mesh } of model.parts) {
                for (const { texture } of mesh.batches)
                    assert.ok(
                        [...actors.values()].some((bank) => bank.textures.has(texture)),
                        id + " " + texture,
                    );
            }
        }
        const targets = new Set(
            [
                ...water,
                ...gates,
                ...gameplay.gravityPads,
                ...gameplay.speedGates,
                ...gameplay.traps,
                ...gameplay.lights,
                ...levers,
                ...pads,
            ].map((object) => object.id),
        );
        const links = [
            ...levers.flatMap((lever) => [...lever.leftLinks, ...lever.rightLinks]),
            ...pads.flatMap((pad) => [...pad.links, ...(pad.releaseLinks ?? [])]),
        ];
        for (const link of links) assert.ok(targets.has(link.id), id + " object " + link.id);
        const sim = new Simulation(level, { gameplay, cells }, actors);
        assert.equal(sim.total, level.total, id);
        for (const hatch of sim.hatches) {
            assert.ok(hatch.minRate >= 1 && hatch.minRate <= hatch.rate, id);
            assert.ok(hatch.rate <= hatch.maxRate && hatch.maxRate <= 99, id);
        }
        const origins = [
            ...[
                ...hatches,
                ...levers,
                ...gameplay.gravityPads,
                ...gameplay.speedGates,
                ...gameplay.traps,
            ].map((device) => device.position),
            ...gates.map((gate) => gate.soundOrigin),
            ...gameplay.portals,
        ];
        for (const { x, y, depth } of origins) {
            assert.ok(cylinderPoint(world.vertices, x, y, depth).every(Number.isFinite), id);
        }
        for (const portal of gameplay.portals) {
            assert.ok(sim.portals.has(portal.destination), id);
            for (const { animations } of actors.values()) {
                assert.ok(animations[portal.entry] && animations[portal.exit], id);
            }
        }
        sim.advance(4.099);
        assert.equal(sim.released, 0, id);
        sim.advance(0.002);
        assert.equal(sim.released, hatches.length, id);
        for (const school of sim.schools)
            for (const member of school.fish)
                assert.ok(fishPlacement(world.vertices, member).every(Number.isFinite), id);
        const sheen = reflections(sim.water, sim.elapsed, [0, 100, 377], world.lighting);
        assert.ok(sheen.every(Number.isFinite), id);
    }
    assert.deepEqual([...themes].sort(), ["bg_mine01", "bg_mine02", "bg_sand_medium", "bg_tree04"]);
    assert.equal(schools, 55);
    assert.equal(fish, 451);
});

test(
    "Revolution sprite timing uses 60 ms per frame divided by the recorded rate",
    { skip },
    async () => {
        const { animations } = readActors(gunzipSync(await load("lemmings.gz")));
        assert.equal(animations.cartwheel.duration, 0.48);
        assert.equal(animations.mine.duration, 1.5);
        assert.equal(animations.shrug.duration, 0.96);
    },
);

test("Revolution hatches alternate direction only when flagged", { skip }, async () => {
    const sim = new Simulation(...(await loadStage(33)));
    const [a, b] = sim.hatches;
    const directions = [a.direction, b.direction];
    assert.ok(a.alternate && !b.alternate);
    sim.advance(sim.hatches[0].firstRelease + 0.01);
    assert.deepEqual(
        sim.lemmings.map((l) => l.direction),
        directions,
    );
    assert.deepEqual([a.direction, b.direction], [-directions[0], directions[1]]);
});

// Isolate one actor on a flat strip, keeping the original clips and device records.
function singleWalker(stage, x, y, gravity = 1) {
    const sim = new Simulation(...stage);
    sim.advance(sim.hatches[0].firstRelease);
    const actor = sim.lemmings.find((a) => a.species !== WEASEL);
    sim.hatches = [];
    sim.lemmings = [actor];
    sim.cells.fill(0);
    sim.exits = [];
    sim.traps = [];
    sim.water = [];
    Object.assign(actor, { x, y, gravity, direction: 1 });
    change(actor, Action.WALK);
    const row = bodyRow(actor, -1);
    sim.cells.fill(SOLID, row * 256, (row + 1) * 256);
    return [sim, actor];
}

test(
    "Revolution gravity pads reverse the feet and fall toward the opposite surface",
    { skip },
    async () => {
        const data = await loadStage(29);
        for (const pad of data[1].gameplay.gravityPads) {
            const y = pad.gravity === 1 ? pad.top : pad.top - 1;
            const [sim, actor] = singleWalker(data, pad.left - 1, y, pad.gravity);
            sim.cells[bodyRow(actor, -1) * 256 + pad.left] |= GRAVITY_PAD;
            sim.advance(0.2);
            assert.equal(actor.gravity, -pad.gravity);
            assert.equal(actor.action, Action.FALL);
            assert.equal(actor.y, y + 3 * pad.gravity);
            assert.equal(actor.spinDuration, 0.72);
            const row = bodyRow(actor, -5);
            sim.cells.fill(SOLID, row * 256, (row + 1) * 256);
            sim.advance(0.2);
            assert.equal(actor.action, Action.WALK);
            assert.equal(actor.spinDuration, 0);
            assert.ok(sim.supported(actor));
        }
    },
);

test(
    "Revolution terrain skills mirror their strokes and support checks on the ceiling",
    { skip },
    async () => {
        const data = await loadStage(47);
        for (const [skill, time] of [
            ["Build", 0.9],
            ["Dig", 0.4],
            ["Mine", 1.1],
            ["Bash", 0.95],
            ["Block", 0.1],
        ]) {
            let first;
            for (const gravity of [1, -1])
                for (const dt of [0.01, time]) {
                    const [sim, actor] = singleWalker(data, 40, 48, gravity);
                    if (skill === "Bash" || skill === "Mine")
                        for (let row = 0; row < 4; row++) {
                            const start = bodyRow(actor, row) * 256 + 41;
                            sim.cells.fill(SOLID, start, start + 6);
                        }
                    assert.ok(sim.selectSkill(skill) && sim.assign(actor));
                    for (let t = 0; t < time - 1e-8; t += dt) sim.advance(Math.min(dt, time - t));
                    const rows = Array.from({ length: 10 }, (_, i) => {
                        const y = gravity === 1 ? 43 + i : 52 - i;
                        return sim.cells.slice(y * 256 + 37, y * 256 + 49);
                    });
                    const result = [
                        rows,
                        actor.action,
                        Math.round(48 + (actor.y - 48) * gravity),
                        Math.round(actor.x),
                    ];
                    if (first) assert.deepEqual(result, first, skill);
                    else first = result;
                    if (skill === "Block") {
                        assert.ok(sim.selectSkill("Bomb") && sim.assign(actor));
                        sim.advance(5);
                        assert.equal(actor.action, Action.EXPLODE);
                    } else assert.ok(sim.terrainRevision > 0, skill);
                }
        }
    },
);

test(
    "Revolution portals use both animation phases, the authored delay and exit guard",
    { skip },
    async () => {
        for (const number of [37, 42]) {
            const data = await loadStage(number);
            const source = data[1].gameplay.portals[0];
            const [sim, actor] = singleWalker(data, source.left - 1, source.y);
            sim.advance(0.2);
            assert.equal(actor.action, Action.CARTWHEEL);
            assert.equal(sim.canAssign(actor), false);
            const target = sim.portals.get(source.destination);
            assert.equal(target.destination, source.id);
            assert.equal(source.delay, number === 37 ? 0.5 : 3);
            const from = actor.depth;
            sim.advance(0.48);
            assert.ok(Math.abs(actor.depth - (from + source.depth - 0.1) / 2) < 1e-8);
            sim.advance(0.96);
            assert.ok(Math.abs(actor.transfer.scale - 0.5) < 1e-8);
            sim.advance(0.49);
            assert.equal(actor.transfer.scale, 0);
            assert.equal(actor.x, source.x);
            assert.equal(actor.depth, source.depth - 0.1);
            sim.advance(source.delay + 0.95);
            assert.equal(actor.transfer.beam, target.id);
            assert.equal(actor.depth, target.depth - 0.1);
            assert.ok(Math.abs(actor.x - target.x - 3) < 1e-8);
            sim.advance(0.96);
            assert.equal(actor.action, Action.WALK);
            assert.equal(actor.x, target.x + 6);
            sim.onBoundary(actor);
            assert.equal(actor.transfer, null);
        }
    },
);

test("Revolution speed gates double movement for five seconds", { skip }, async () => {
    const data = await loadStage(47);
    const gate = data[1].gameplay.speedGates[0];
    const [sim, actor] = singleWalker(data, gate.left - 1, gate.bottom);
    sim.advance(0.2);
    assert.equal(actor.boost, 5);
    sim.advance(5);
    assert.equal(actor.x, (gate.left + 50) % 256);
    assert.equal(actor.boost, 0);
    sim.advance(1);
    assert.equal(actor.x, (gate.left + 55) % 256);
});

test("Revolution acid lemmings walk on acid and sink in lava", { skip }, async () => {
    const sim = new Simulation(...(await loadStage(48)));
    const actor = { species: ACID_LEMMING, gravity: 1 };
    for (const section of [sim.water.find((s) => s.acid), sim.water.find((s) => s.lava)]) {
        actor.x = section.left;
        actor.y = section.bottom + 1;
        change(actor, Action.WALK);
        assert.ok(sim.cell(actor.x, actor.y - 1) & (section.acid ? ACID : LAVA));
        sim.enterWater(actor, actor.x);
        assert.equal(actor.action, section.acid ? Action.WALK : Action.DROWN);
        if (section.acid) assert.ok(sim.supported(actor));
    }
});

test("Revolution limit gates wait for the final crossing before closing", { skip }, async () => {
    for (const number of [42, 44]) {
        const sim = new Simulation(...(await loadStage(number)));
        const gate = sim.gates.find((gate) => gate.mode);
        const horizontal = gate.mode === 2;
        assert.equal(horizontal, number === 42);
        assert.equal(gate.limit, horizontal ? 10 : 5);
        for (let i = 1; i <= gate.limit; i++) {
            sim.onBoundary({
                x: gate.left,
                y: gate.top - 1,
                gravity: 1,
                direction: 1,
                action: horizontal ? Action.WALK : Action.FALL,
                fallen: 0,
            });
            assert.equal(gate.passed, i);
            if (i < gate.limit) assert.equal(gate.closeAt, Infinity);
        }
        assert.ok(Number.isFinite(gate.closeAt));
        sim.advance(gate.closeAt);
        assert.equal(gate.target, 1);
        assert.equal(gate.position, 0);
        sim.advance(1 / 3);
        assert.ok(sim.cell(gate.left, gate.bottom) & GATE);
    }
});

test(
    "Revolution lever commands change the speed gate only in the current run",
    { skip },
    async () => {
        const stage = await loadStage(64);
        const sim = new Simulation(...stage);
        const gate = sim.speedGates[0];
        const lever = sim.levers.find((l) => l.rightLinks.some((link) => link.id === gate.id));
        assert.equal(gate.enabled, false);
        checkSwitches(sim, { x: lever.left, y: lever.bottom, direction: 1 });
        assert.equal(gate.enabled, true);
        assert.equal(new Simulation(...stage).speedGates[0].enabled, false);
    },
);

test(
    "Revolution crumbling cells disappear 400 ms after contact, even with repeated steps",
    { skip },
    async () => {
        const stage = await loadStage(71);
        const index = stage[1].cells.findIndex((flags) => flags & CRUMBLING);
        assert.ok(index >= 0);
        const [sim, actor] = singleWalker(stage, index % 256, Math.floor(index / 256) + 1);
        sim.cells[index] = stage[1].cells[index];
        sim.onBoundary(actor);
        sim.advance(0.1);
        sim.onBoundary(actor);
        sim.advance(0.299);
        assert.ok(sim.cells[index] & CRUMBLING);
        sim.advance(0.001);
        assert.equal(sim.cells[index], 0);
        assert.equal(sim.terrainRevision, 1);
    },
);

test("Revolution levers can disable another lever", { skip }, async () => {
    const sim = new Simulation(...(await loadStage(91)));
    const controller = sim.levers.find((l) => l.id === 6);
    const target = sim.levers.find((l) => l.id === 2);
    function pull(lever) {
        checkSwitches(sim, { x: lever.left, y: lever.bottom, direction: -lever.direction });
    }
    pull(controller);
    assert.equal(target.enabled, true);
    sim.advance(controller.duration);
    pull(controller);
    assert.equal(target.enabled, false);
    const direction = target.direction;
    pull(target);
    assert.equal(target.direction, direction);
    sim.advance(controller.duration);
    pull(controller);
    assert.equal(target.enabled, true);
});

test("Revolution left-facing bashers open a continuous tunnel for walkers", { skip }, async () => {
    const stage = await loadStage(47);
    for (const gravity of [1, -1]) {
        for (const origin of [40, 0]) {
            const [sim, actor] = singleWalker(stage, origin + 0.5, 48, gravity);
            actor.direction = -1;
            const follower = { ...actor, x: origin + 2 };
            const cell = (distance, row) =>
                bodyRow(actor, row) * COLUMNS + ((origin - distance + COLUMNS) % COLUMNS);
            for (let distance = 1; distance <= 6; distance++)
                for (let row = 0; row < 4; row++) sim.cells[cell(distance, row)] = SOLID;
            assert.ok(sim.selectSkill("Bash") && sim.assign(actor));
            const cycle = actor.work.duration;
            sim.advance(cycle * 0.12 - 0.001);
            assert.equal(sim.cells[cell(1, 0)], SOLID);
            sim.advance(0.001);
            for (let row = 0; row < 4; row++) assert.equal(sim.cells[cell(1, row)], 0);
            assert.equal(sim.cells[cell(2, 0)], 0);
            assert.equal(sim.cells[cell(2, 1)], SOLID);
            sim.advance(cycle * 2.88);
            assert.equal(actor.action, Action.BASH);
            sim.advanceActor(follower, 0.8);
            assert.equal(follower.direction, -1);
            assert.equal(follower.x, (origin - 2 + COLUMNS) % COLUMNS);
            assert.equal(follower.y, 48);
        }
    }
});

test("Revolution bashers cannot skip a protected column", { skip }, async () => {
    const stage = await loadStage(47);
    for (const flags of [SOLID | STEEL, SOLID | 8, BLOCKED]) {
        const [sim, actor] = singleWalker(stage, 40.5, 48);
        actor.direction = -1;
        sim.cells[48 * COLUMNS + 39] = flags;
        sim.cells[48 * COLUMNS + 38] = SOLID;
        assert.ok(sim.selectSkill("Bash") && sim.assign(actor));
        sim.advance(actor.work.duration * 0.12);
        assert.equal(sim.cell(39, 48), flags);
        assert.equal(sim.cell(38, 48), SOLID);
        assert.equal(actor.action, Action.WALK);
    }
});

test(
    "Revolution original work clips cut the first row at the scheduled stroke",
    { skip },
    async () => {
        const stage = await loadStage(47);
        for (const [skill, deadline, x, y] of [
            ["Mine", 1.5 * 0.2, 41, 47],
            ["Bash", 1.44 * 0.12, 41, 48],
            ["Dig", 1.2 * 0.25, 40, 47],
        ]) {
            const [sim, actor] = singleWalker(stage, 40, 48);
            if (skill !== "Dig") {
                for (let row = 48; row <= 51; row++) sim.cells[row * 256 + x] = SOLID;
            }
            assert.ok(sim.selectSkill(skill) && sim.assign(actor));
            sim.advance(deadline - 0.001);
            assert.equal(sim.cell(x, y), SOLID, skill);
            sim.advance(0.001);
            assert.equal(sim.cell(x, y), 0, skill);
            const chips = sim.debris.filter((chip) => chip.x === x && chip.y === y);
            assert.equal(chips.length, 12);
            assert.equal(chips.filter((chip) => chip.flat).length, 4);
            if (skill === "Bash") sim.advance(1.44 * (0.64 - 0.12));
            const rows = new Set(sim.debris.map((chip) => chip.y));
            const expected = { Dig: [47], Mine: [49, 47], Bash: [48, 51] };
            assert.deepEqual([...rows], expected[skill]);
            if (skill === "Dig") assert.equal(sim.debris.length, 12);
        }
    },
);

test(
    "Revolution weasels patrol before release and pause for the punch clip",
    { skip },
    async () => {
        const stage = await loadStage(28);
        const sim = new Simulation(...stage);
        const [enemy] = sim.lemmings;
        assert.equal(enemy.species, WEASEL);
        assert.equal(sim.assign(enemy), false);
        assert.equal(enemy.floater, true);
        sim.advance(0.2);
        assert.equal(sim.released, 0);
        assert.equal(enemy.x, 156);
        sim.advance(sim.hatches[0].firstRelease - sim.elapsed);
        const victim = sim.lemmings.find((actor) => actor.species !== WEASEL);
        Object.assign(victim, { x: enemy.x, y: enemy.y, direction: enemy.direction });
        change(victim, Action.WALK);
        sim.advance(0.01);
        assert.ok(victim.removed);
        assert.equal(sim.airborne.length, 1);
        assert.equal(sim.airborne[0].species, victim.species);
        assert.ok([Action.FALL, Action.CARTWHEEL].includes(sim.airborne[0].action));
        assert.ok(PUNCHES.includes(enemy.action));
        const { x } = enemy;
        sim.advance(0.479);
        assert.equal(enemy.x, x);
        sim.advance(0.001);
        assert.equal(enemy.action, Action.WALK);
        assert.equal(sim.saved, 0);
        sim.hatches = [];
        sim.released = sim.total;
        sim.advance(0.1);
        assert.equal(sim.finished, true);
        assert.equal(new Simulation(...stage).lemmings[0].x, 155);
    },
);

test("Revolution hazardous ground holds the drowning pose for two seconds", { skip }, async () => {
    const stage = await loadStage(50);
    const index = stage[1].cells.findIndex((flags) => flags & HAZARD);
    assert.ok(index >= 0);
    const [sim, actor] = singleWalker(stage, index % 256, Math.floor(index / 256) + 1);
    sim.cells[index] = stage[1].cells[index];
    const { y } = actor;
    sim.onBoundary(actor);
    assert.equal(actor.action, Action.DROWN);
    sim.advance(1.99);
    assert.equal(actor.y, y);
    assert.equal(actor.removed, false);
    sim.advance(0.01);
    assert.equal(actor.removed, false);
    sim.advance(0.001);
    assert.ok(actor.removed);
});

test(
    "Revolution moving rollers clear the leading edge and reverse at steel",
    { skip },
    async () => {
        const stage = await loadStage(20);
        const sim = new Simulation(...stage);
        const [trap] = sim.traps;
        const { motion } = trap;
        sim.cells.fill(0);
        const index = 47 * 256 + 156;
        sim.cells[index] = SOLID;
        sim.cells[index + 256] = SOLID | STEEL;
        sim.advance(0.05);
        assert.equal(sim.cells[index], 0);
        assert.equal(sim.cells[index + 256], SOLID | STEEL);
        assert.equal(motion.reverse, true);
        assert.equal(motion.x, 157.5);
        assert.equal(trap.boxes[0].left, 154.5);
        assert.equal(trap.boxes[0].bottom, 43);
        trap.enabled = false;
        sim.advance(0.3);
        assert.equal(motion.x, 157.5);
        const fresh = new Simulation(...stage);
        assert.equal(fresh.traps[0].motion.x, 157);
        assert.equal(fresh.traps[0].boxes[0].left, 153);
        const stationary = new Simulation(...(await loadStage(24)));
        assert.equal(stationary.traps[0].motion, null);
    },
);

test("Revolution route commands wait for the next shared vertex", { skip }, async () => {
    const sim = new Simulation(...(await loadStage(80)));
    const [lever] = sim.levers;
    const { motion } = sim.devices.get(3);
    checkSwitches(sim, { x: lever.left, y: lever.bottom, direction: 1 });
    assert.equal(motion.requested, 1);
    sim.advance(1.89);
    assert.equal(motion.route, 0);
    sim.advance(0.02);
    assert.equal(motion.route, 1);
    assert.equal(motion.x, 20);
    assert.ok(Math.abs(motion.y - 32.9) < 1e-8);
});

test("Revolution sensors and indicator lights respond to their own links", { skip }, async () => {
    const sim = new Simulation(...(await loadStage(53)));
    const pad = sim.pads.find((p) => p.id === 4);
    const gate = sim.gates.find((g) => g.id === 8);
    const [enemy] = sim.lemmings;
    Object.assign(enemy, { x: pad.left + 1, y: pad.bottom + 1 });
    assert.equal(gate.target, 1);
    sim.advance(0.01);
    assert.equal(pad.pressed, true);
    assert.equal(gate.target, 0);
    enemy.x = pad.right + 2;
    sim.advance(0.01);
    assert.equal(pad.pressed, false);
    const stage = await loadStage(87);
    const lights = new Simulation(...stage);
    const lever = lights.devices.get(23);
    checkSwitches(lights, { x: lever.left, y: lever.bottom, direction: 1 });
    assert.deepEqual(
        lights.lights.map((l) => l.enabled),
        [false, false, true, true, true],
    );
    assert.equal(new Simulation(...stage).devices.get(3).enabled, false);
});

test(
    "Revolution boarding reaches the basket before the last balloon takes off",
    { skip },
    async () => {
        const sim = new Simulation(...(await loadStage(1)));
        sim.advance(sim.hatches[0].firstRelease);
        const [actor] = sim.lemmings;
        const [exit] = sim.exits;
        sim.hatches = [];
        sim.total = 1;
        Object.assign(actor, { x: exit.right, y: exit.top });
        sim.onBoundary(actor);
        sim.advance(0.999);
        assert.ok(actor.boarding);
        assert.equal(sim.finished, false);
        assert.equal(sim.saved, 0);
        sim.advance(0.001);
        assert.equal(sim.finished, true);
        assert.equal(sim.saved, 1);
        assert.ok(exit.departing);
        const { x, y, depth } = exit;
        sim.advance(1);
        assert.equal(exit.x, x + 0.5);
        assert.equal(exit.y, y + 5);
        assert.equal(exit.depth, depth + 0.5);
        assert.equal(sim.saved, 1);
        assert.equal(sim.resultsReady, false);
        sim.advance(5);
        assert.equal(sim.resultsReady, true);
        // The ascent is integrated in two steps from a random bobbing phase.
        assert.ok(Math.abs(exit.y - (y + 30)) < 1e-12);
    },
);

test("Revolution locks the result at timeout while the scene keeps moving", { skip }, async () => {
    const [level, world, actors] = await loadStage(1);
    const sim = new Simulation({ ...level, seconds: 5, required: 1 }, world, actors);
    sim.advance(4.5);
    const [actor] = sim.lemmings;
    const [exit] = sim.exits;
    Object.assign(actor, { x: exit.right, y: exit.top });
    sim.onBoundary(actor);
    assert.ok(actor.boarding);
    sim.advance(0.5);
    assert.equal(sim.remaining, 0);
    assert.deepEqual(sim.result, { saved: 0, success: false, showAt: 11 });
    sim.advance(5.99);
    assert.equal(sim.saved, 1);
    assert.equal(sim.result.saved, 0);
    assert.equal(sim.resultsReady, false);
    const game = new RevolutionGame(null, {});
    game.simulation = sim;
    const movies = [];
    game.movie = (name) => movies.push(name);
    game.updateSimulation(0.02);
    assert.equal(sim.resultsReady, true);
    assert.deepEqual(movies, ["failed"]);
});

test("Revolution impact uses BITS.SPR only beyond the safe fall distance", { skip }, async () => {
    const stage = await loadStage(4);
    const bits = readImpact(gunzipSync(await load("impact.gz")));
    assert.equal(Object.keys(bits.animations).length, 8);
    assert.equal(bits.animations[0].frames.length, 16);
    assert.equal(bits.animations[4].frames.length, 8);
    for (const drop of [30, 31]) {
        const [sim, actor] = singleWalker(stage, 60, 30);
        actor.y += drop;
        change(actor, Action.FALL);
        sim.advance(drop / 20);
        assert.equal(actor.y, 30);
        if (drop === 30) {
            assert.equal(actor.action, Action.WALK);
            assert.equal(sim.particles.length, 0);
            continue;
        }
        assert.ok(actor.removed);
        assert.equal(sim.particles.length, 16);
        assert.deepEqual(
            sim.particles.slice(0, 6).map((p) => p.clip),
            [0, 1, 2, 2, 3, 3],
        );
        assert.ok(sim.particles.slice(6).every((p) => p.clip === null));
        sim.advance(6);
        assert.equal(sim.particles.length, 0);
    }
});

test(
    "Revolution builder carries the textured mesh until the placement stroke",
    { skip },
    async () => {
        const stage = await loadStage(5);
        for (const direction of [1, -1]) {
            const [sim, actor] = singleWalker(stage, 40, 48);
            actor.direction = direction;
            assert.ok(sim.assign(actor));
            assert.equal(stepPose(actor), null);
            sim.advance(0.3);
            const start = stepPose(actor);
            assert.equal(start.swing, 0);
            const mesh = stepMesh(stage[1].vertices, actor);
            assert.equal(mesh.length, 10 * 6 * 8);
            assert.ok(mesh.every(Number.isFinite));
            sim.advance(0.3);
            const end = stepPose(actor);
            assert.ok(end.swing > 0 && end.growth > start.growth);
            assert.ok((end.x - start.x) * direction > 0);
            assert.equal(sim.terrainRevision, 0);
            sim.advance(0.12);
            assert.equal(sim.terrainRevision, 1);
            sim.advance(0.01);
            assert.equal(stepPose(actor), null);
        }
    },
);

test("Revolution wall turns and falls keep the sprite on the open side", { skip }, async () => {
    const stage = await loadStage(5);
    const [sim, actor] = singleWalker(stage, 40, 48);
    const view = stage[2].get(0).animations.walk.frames[0][2];
    assert.equal(spriteOrigin(view, true), view.width - view.origin);
    for (let i = 0; i < 4; i++) sim.cells[256 * (48 + i) + 41] = SOLID;
    sim.advance(0.2);
    assert.equal(actor.direction, -1);
    assert.equal(actor.x, 41);
    assert.ok(spriteColumn(sim, actor, view) < 41);
    change(actor, Action.FALL);
    sim.cells.fill(0, 256 * 47, 256 * 48);
    sim.advance(0.05);
    assert.equal(actor.y, 47);
    assert.ok(spriteColumn(sim, actor, view) < 41);
    assert.equal(actor.x, 41);
});

test(
    "Revolution tests a fall at the starting boundary before entering solid ground",
    { skip },
    async () => {
        const stage = await loadStage(5);
        for (const gravity of [1, -1]) {
            const [sim, actor] = singleWalker(stage, 40, 48, gravity);
            change(actor, Action.FALL);
            sim.advance(0.01);
            assert.equal(actor.action, Action.WALK);
            assert.equal(actor.y, 48);
        }
    },
);

test("Revolution material keys wrap in their signed direction", () => {
    const keys = [
        { time: 0.5, channels: [0, 0, -0.2, 0.2] },
        { time: 1, channels: [0.8, 0.2, -0.2, 0.4] },
    ];
    assert.deepEqual(materialOffset(keys, 0.25), [-0.1, -0.1]);
    assert.deepEqual(materialOffset(keys, 0.5), [0.8, -0.2]);
});

test("Revolution scenery clips use their own trimmed rectangles and loop", { skip }, async () => {
    const { effects } = readSceneryAssets(gunzipSync(await load("scenery.gz")));
    for (const [name, count] of [
        ["fire", 16],
        ["smoke", 13],
        ["bubbles", 8],
    ]) {
        const effect = effects.get(name);
        assert.equal(effect.clip.frames.length, count);
        const first = effectFrame(effect, 0);
        assert.notDeepEqual(effectFrame(effect, effect.clip.duration / 2), first);
        assert.deepEqual(effectFrame(effect, effect.clip.duration), first);
    }
});

test(
    "Revolution fish use a fixed simulation step and fresh state on restart",
    { skip },
    async () => {
        const stage = await loadStage(2);
        const a = new Simulation(...stage),
            b = new Simulation(...stage);
        assert.equal(a.schools[0].fish.length, 8);
        b.schools = structuredClone(a.schools);
        const start = structuredClone(a.schools);
        a.advance(0.5);
        for (let i = 0; i < 60; i++) b.advance(1 / 120);
        assert.deepEqual(a.schools, b.schools);
        assert.notDeepEqual(a.schools, start);
        assert.notEqual(new Simulation(...stage).schools[0].fish, a.schools[0].fish);
    },
);

test("Revolution wave highlights stay on the surface of each liquid", { skip }, async () => {
    for (const [level, rgb] of [
        [2, [0, 0, 192]],
        [83, [0, 192, 0]],
        [42, [192, 192, 0]],
    ]) {
        const sim = new Simulation(...(await loadStage(level)));
        const pool = sim.water.find((s) => s.depth > 0 && s.color.every((v, i) => v === rgb[i]));
        assert.ok(pool);
        const base = rgb.map((value) => Math.fround(value / 255));
        for (const time of [0, 0.3]) {
            const mesh = waterMesh([pool], time);
            const position = (i) => mesh.slice(i * 6, i * 6 + 3);
            const color = (i) => [...mesh.slice(i * 6 + 3, i * 6 + 6)];
            for (let i = 0; i < 6; i++) assert.deepEqual(color(i), base);
            assert.deepEqual(position(2), position(6));
            assert.deepEqual(position(5), position(8));
            assert.deepEqual(color(6), color(7));
            assert.deepEqual(color(8), color(11));
            assert.ok([6, 8].some((i) => color(i).some((value, j) => value > base[j])));
        }
    }
});

test("Revolution fluids have distinct alpha, motion and contact effects", { skip }, async () => {
    const stage = await loadStage(48);
    const sim = new Simulation(...stage);
    const acid = sim.water.find((s) => s.acid),
        lava = sim.water.find((s) => s.lava);
    assert.equal(waterOpacity(acid, 1), 1);
    assert.equal(waterOpacity(acid, 3), 127 / 255);
    assert.equal(waterOpacity(lava, 0), 1);
    lava.target = 0;
    const initial = lava.depth;
    advanceWater(sim.cells, [lava], 1);
    assert.equal(lava.depth, initial - 0.5);
    for (const section of [lava, acid]) {
        const actor = {
            species: 0,
            x: section.left,
            y: Math.floor(section.bottom + section.depth),
            depth: 0.5,
            gravity: 1,
        };
        sim.enterWater(actor, actor.x);
        assert.equal(actor.action, Action.DROWN);
        assert.equal(sim.spray.length, 0);
        sim.advanceActor(actor, 1 / 60);
        assert.equal(sim.spray.length, section.lava ? 3 : 0);
        sim.advanceActor(actor, 1 / 60);
        if (section.lava) {
            assert.equal(sim.spray.length, 6);
            assert.ok(sim.spray[3].y < sim.spray[0].y);
            sim.spray.length = 0;
        }
    }
    const swimmer = {
        species: 0,
        x: lava.left,
        y: Math.floor(lava.bottom + lava.depth),
        depth: 0.5,
        gravity: 1,
    };
    sim.enterWater(swimmer, swimmer.x);
    sim.advanceActor(swimmer, 2 / 60);
    assert.equal(sim.spray.length, 6);
    assert.ok(sim.spray.every((p) => p.name === "smoke"));
    assert.equal(new Simulation(...stage).spray.length, 0);
    sim.advance(1);
    assert.equal(sim.spray.length, 0);
    const waterStage = await loadStage(2);
    const lake = new Simulation(...waterStage);
    const pool = lake.water[0];
    assert.equal(waterOpacity(pool, 0), 128 / 255);
    lake.enterWater(
        { species: 0, x: pool.left, y: Math.floor(pool.top), depth: 0.5, gravity: 1 },
        pool.left,
    );
    assert.equal(lake.spray.length, 10);
    assert.ok(lake.spray.every((p) => p.name === "bubbles"));
    assert.equal(
        waterGlows(waterStage[1].vertices, lake.water, 0).get(pool.glow).length,
        4 * 6 * 8,
    );
});

test("Revolution level 90 keeps the strongest glow at the moving waterline", { skip }, async () => {
    const stage = await loadStage(90);
    const pool = new Simulation(...stage).water[0];
    const { textures } = readSceneryAssets(gunzipSync(await load("scenery.gz")));
    const { width, height, pixels } = textures.get(pool.glow);
    const alpha = (v) => pixels[4 * width * Math.round(v * (height - 1)) + 3];
    const sample = (elapsed) => {
        const data = waterGlows(stage[1].vertices, [pool], elapsed).get(pool.glow);
        const edge = new Map();
        for (let i = 0; i < data.length; i += 8) {
            if (data[i + 3] === 0) edge.set(data[i + 1], data[i + 4]);
        }
        return [...edge].sort(([a], [b]) => a - b);
    };
    const [surface, ring, top] = sample(0);
    assert.ok(alpha(surface[1]) > alpha(ring[1]));
    assert.ok(alpha(ring[1]) > alpha(top[1]));
    assert.deepEqual(ring, [16, (16 - pool.top) / 8]);
    assert.deepEqual(top, [pool.top + 8, 1]);
    const [wave, ...fixed] = sample(0.5);
    assert.notEqual(wave[0], surface[0]);
    assert.equal(wave[1], surface[1]);
    assert.deepEqual(fixed, [ring, top]);
});

test("Revolution water uses the right vertex for reflection and the current midpoint for light", () => {
    const lightIndices = new Uint8Array(128 * 96);
    lightIndices[14 * 128 + 6] = 1;
    lightIndices[12 * 128 + 6] = 2;
    const lighting = {
        lightIndices,
        colors: [
            [0, 0, 0],
            [1, 0.5, 0],
            [0, 0.5, 1],
        ],
    };
    const pool = {
        left: 8,
        right: 16,
        bottom: 10,
        depth: 8,
        maxDepth: 8,
        sector: 0,
        reflection: Array(8).fill([0, 0, 0]),
        corners: [0, 8].map((x) => ({ base: [x, 0, 0], axis: [0, 1, 0] })),
        normals: [
            [0, 0, 1],
            [1, 0, 0],
        ],
    };
    const tint = () => [...reflections([pool], 0, [8, 0, 8], lighting).slice(39, 42)];
    assert.deepEqual(tint(), [1, 0.75, 0.5]);
    pool.depth = 4;
    assert.deepEqual(tint(), [0.5, 0.75, 1]);
});

test("Revolution ground tasks can interrupt different supported strokes", { skip }, async () => {
    const stage = await loadStage(47);
    for (const skill of ["Build", "Bash", "Dig", "Mine"]) {
        for (const next of ["Build", "Bash", "Dig", "Mine", "Block"]) {
            const [sim, actor] = singleWalker(stage, 40, 48);
            sim.selectSkill(skill);
            assert.ok(sim.assign(actor));
            sim.advance(0.01);
            sim.selectSkill(next);
            const stock = sim.stock;
            assert.equal(sim.assign(actor), skill !== next);
            assert.equal(sim.stock, stock - Number(skill !== next));
            assert.equal(actor.action, next.toLowerCase());
            if (next === "Block") {
                sim.selectSkill("Build");
                assert.equal(sim.canAssign(actor), false);
            }
        }
    }
});

test(
    "Revolution support tracks the task, direction, species and terrain flags",
    { skip },
    async () => {
        const [sim, actor] = singleWalker(await loadStage(47), 0, 48);
        actor.direction = -1;
        const floor = 47 * 256;
        sim.cells[floor + 255] = 0;
        assert.ok(sim.supported(actor));
        for (const action of [Action.BUILD, Action.BASH]) {
            actor.action = action;
            assert.equal(sim.supported(actor), false);
        }
        actor.action = Action.WALK;
        for (const flags of [PASS_THROUGH | SOLID, TRAMPOLINE | SOLID, WATER, ACID, LAVA]) {
            sim.cells[floor] = flags;
            assert.equal(sim.supported(actor), false);
        }
        sim.cells[floor] = WATER | SOLID;
        assert.ok(sim.supported(actor));
        sim.cells[floor] = WATER;
        actor.species = WATER_LEMMING;
        assert.ok(sim.supported(actor));
    },
);

test(
    "Revolution blockers center themselves and release their cells when the floor crumbles",
    { skip },
    async () => {
        const stage = await loadStage(47);
        for (const gravity of [1, -1]) {
            const [sim, actor] = singleWalker(stage, 40, 48, gravity);
            actor.depth = 0.53;
            sim.selectSkill("Block");
            assert.ok(sim.assign(actor));
            const floor = bodyRow(actor, -1) * 256 + 40;
            sim.crumbling.set(floor, sim.elapsed + 0.4);
            sim.advance(0.2);
            assert.ok(Math.abs(actor.depth - 0.51) < 1e-8);
            assert.ok(sim.cells.some((f) => f & BLOCKED));
            sim.advance(0.2);
            assert.equal(actor.depth, 0.5);
            assert.equal(actor.action, Action.FALL);
            assert.ok(!sim.cells.some((f) => f & BLOCKED));
            sim.advance(0.1);
            assert.equal(actor.y, 48 - 2 * gravity);
        }
    },
);

test("Revolution light lookup wraps columns and preserves per-vertex and additive colors", () => {
    const lightIndices = new Uint8Array(128 * 96);
    lightIndices[127] = 1;
    const lighting = {
        lightIndices,
        colors: [
            [1, 1, 1],
            [0.2, 0.4, 0.6],
        ],
    };
    assert.deepEqual(lightAt(lighting, -1, 0), lighting.colors[1]);
    assert.deepEqual(lightAt(lighting, 256, 0), lighting.colors[0]);
    const light = modelLight(lighting, { lightOrigin: { x: 254.5, y: 0.1 } });
    const data = [0, 0, 0, 0, 0, 0.1, 0.2, 0.3, 0.4];
    const result = [];
    for (const [flat, blend] of [
        [true, Blend.OPAQUE],
        [false, Blend.OPAQUE],
        [true, Blend.ADDITIVE],
    ])
        appendBatch(result, { flat, blend, data }, light);
    assert.deepEqual(result.slice(5, 9), [0.6, 0.7, 0.8, 0.4]);
    assert.deepEqual(result.slice(9), [...data, ...data]);
});

test(
    "Revolution finishes a miner's cut when a new task interrupts the movement",
    { skip },
    async () => {
        const stage = await loadStage(47);
        const [sim, actor] = singleWalker(stage, 40, 48);
        sim.cells.fill(SOLID, 46 * 256, 47 * 256);
        sim.selectSkill("Mine");
        assert.ok(sim.assign(actor));
        sim.advance(0.38);
        assert.ok(actor.work.cut && actor.y > 47 && actor.y < 48);
        sim.selectSkill("Build");
        assert.ok(sim.assign(actor));
        assert.deepEqual([actor.x, actor.y], [41, 47]);
        sim.advance(actor.work.duration);
        assert.equal(actor.y, 48);
    },
);

test(
    "Revolution bombers stop at the first floor or ceiling during the crouch",
    { skip },
    async () => {
        const stage = await loadStage(47);
        for (const gravity of [1, -1]) {
            for (const distance of [0, 0.25, 3.5]) {
                const [sim, actor] = singleWalker(stage, 40, 48, gravity);
                actor.y += distance * gravity;
                if (distance) change(actor, Action.FALL);
                sim.beginExplosion(actor);
                sim.advance(0.2);
                assert.equal(actor.y, 48);
                sim.advance(0.2);
                assert.equal(actor.y, 48);
                assert.equal(actor.action, Action.EXPLODE);
            }
        }
    },
);

test(
    "Revolution retains floating speed during detonation and launches sparks outwards",
    { skip },
    async () => {
        const stage = await loadStage(47);
        for (const [action, speed] of [
            [Action.FALL, 20],
            [Action.FLOAT, 10],
        ]) {
            const [sim, actor] = singleWalker(stage, 40, 70);
            sim.cells.fill(0);
            actor.floater = action === Action.FLOAT;
            change(actor, action);
            actor.countdown = 0.01;
            sim.advance(0.01);
            assert.equal(actor.action, Action.EXPLODE);
            const y = actor.y;
            sim.advance(0.1);
            assert.ok(Math.abs(actor.y - (y - speed * 0.1)) < 1e-8);
            sim.advance(sim.actors.get(actor.species).animations.explode.duration - 0.1);
            const spark = sim.particles.find((p) => p.clip === null);
            const launch = { ...spark, vx: 0, vy: 0, vz: 0, age: 1 };
            const expected = cylinderPoint(
                stage[1].vertices,
                spark.x,
                spark.y + 40,
                spark.depth + 10,
            );
            expected[1] += particleHeight(launch);
            assert.ok(
                impactPosition(stage[1].vertices, launch).every(
                    (v, i) => Math.abs(v - expected[i]) < 1e-8,
                ),
            );
        }
    },
);

test(
    "Revolution rollers reverse on the same steel cells at different frame rates",
    { skip },
    async () => {
        const stage = await loadStage(38);
        const positions = (fps) => {
            const sim = new Simulation(...stage);
            for (let i = 0; i < 10 * fps; i++) sim.advance(1 / fps);
            return sim.traps
                .filter((trap) => trap.motion)
                .map(({ motion }) => [
                    Math.round(motion.x * 1000),
                    Math.round(motion.y * 1000),
                    motion.reverse,
                ]);
        };
        const expected = positions(60);
        assert.equal(expected.length, 3);
        assert.deepEqual(positions(30), expected);
        assert.deepEqual(positions(144), expected);
    },
);

test("Revolution positions the cursor and skill hits in the same logical viewport", () => {
    for (const width of [640, 853]) {
        const rect = { left: 50, top: 95, width: width * 1.5, height: 720 };
        const canvas = { getBoundingClientRect: () => rect };
        const { x, y } = interfacePoint(canvas, width, 110, 197);
        assert.deepEqual([x, y], [40, 68]);
        assert.equal(skillAt(x, y), 1);
    }
});

test(
    "Revolution submits complete glyph regions and flips Spanish opening punctuation",
    { skip: !existsSync(new URL("interface.gz", config.assetsURL)) },
    async () => {
        const levels = readLevelMap(await load("levelmap.dat"));
        const art = readInterface(gunzipSync(await load("interface.gz")), levels);
        const quads = [];
        const ui = Object.assign(Object.create(RevolutionInterface.prototype), {
            art,
            images: art.images,
            batch: {
                draw(font, x, y, w, h, source) {
                    assert.equal(font, art.images.get("^FONT"));
                    assert.equal(source.height, art.lineHeight);
                    assert.equal(Math.abs(w), source.width / 2);
                    assert.equal(Math.abs(h), art.lineHeight / 2);
                    quads.push({ x, y, w, h });
                },
            },
        });
        const width = ui.text("¿A?", 40, 12, undefined, "left", 0.5);
        const [opening, letter, closing] = quads;
        assert.ok(opening.w < 0 && opening.h < 0);
        assert.equal(opening.x + opening.w, 40);
        assert.equal(opening.y + opening.h, 12);
        assert.equal(letter.x, opening.x);
        assert.equal(closing.x + closing.w, 40 + width);
    },
);

test("Revolution maps all ten skill tabs and keeps their eight-pixel gaps", () => {
    for (let i = 0; i < 10; i++) {
        const y = 12 + i * 40;
        assert.equal(skillAt(18, y), i);
        assert.equal(skillAt(89, y + 31), i);
        assert.equal(skillAt(39, y + 32), -1);
        assert.equal(skillAt(90, y), -1);
    }
    assert.equal(skillAt(18, 412), -1);
});

test("Revolution reserves the menu track and can choose all twelve gameplay tracks", () => {
    for (let i = 0; i < 12; i++)
        assert.equal(
            levelTrack(() => (i + 0.5) / 12),
            i + 2,
        );
});

test(
    "Revolution loads the original cursors and keys the bomb on grey",
    { skip: !existsSync(new URL("interface.gz", config.assetsURL)) },
    async () => {
        const levels = readLevelMap(await load("levelmap.dat"));
        const { images } = readInterface(gunzipSync(await load("interface.gz")), levels);
        for (const key of [
            "_CURLEMLEFT",
            "_CURLEMRIGHT",
            "_CURNOLEMLEFT",
            "_CURNOLEMRIGHT",
            "_CURENT",
            "_CUREXIT",
        ]) {
            assert.equal(images.get(key).width, key === "_CURENT" ? 28 : 32);
        }
        const { pixels, width } = images.get("SHEETS/$GREYSCALE0");
        const alpha = (x, y) => pixels[(y * width + x) * 4 + 3];
        assert.equal(alpha(0, 0), 0);
        assert.equal(alpha(17, 24), 0);
        assert.equal(alpha(9, 15), 255);
        assert.equal(alpha(9, 24), 255);
    },
);

test("Revolution reuses the enhanced menu logo at the original results size", () => {
    const ui = Object.create(RevolutionInterface.prototype);
    const draws = [];
    const size = { width: 640, height: 480 };
    ui.margin = 106;
    ui.art = { images: new Map([["SMALL_BACK", size]]) };
    ui.originalImages = new Map([["SMALL_BACK", "original"]]);
    ui.batch = { draw: (...args) => draws.push(args), uploadBitmap: (image) => image };
    ui.gl = { isContextLost: () => false };
    ui.installEnhancements({ mainLogo: "logo" });
    ui.setEnhanced(true);
    ui.background("SMALL_BACK");
    ui.setEnhanced(false);
    ui.background("SMALL_BACK");
    ui.installEnhancements({ mainLogo: null });
    ui.setEnhanced(true);
    ui.background("SMALL_BACK");
    assert.deepEqual(draws, [
        ["logo", 204, 0, 444, 333],
        ["original", 106, 0, 640, 480],
        ["original", 106, 0, 640, 480],
    ]);
});

test("Revolution switches aspect ratios without resetting a paused level", () => {
    const canvas = { width: 2560, height: 1440 };
    const game = new RevolutionGame(canvas, { definition: config });
    game.aspectRatio = "16:9";
    game.gl = { canvas, isContextLost: () => false };
    game.screen = Screen.PAUSE;
    const simulation = { elapsed: 10 };
    game.simulation = simulation;
    let saved;
    game.preferences = {
        save: (settings) => {
            saved = settings;
        },
    };
    const views = [];
    game.ui = Object.assign(Object.create(RevolutionInterface.prototype), {
        gl: game.gl,
        batch: { setViewport: (w, h) => views.push([w, h]) },
        drawMenu() {
            assert.equal(game.screen, Screen.PAUSE);
            assert.equal(game.simulation, simulation);
        },
    });
    game.setAspectRatio("4:3");
    assert.equal(saved.aspectRatio, "4:3");
    assert.equal(canvas.width, 1920);
    assert.equal(game.ui.margin, 0);
    game.setAspectRatio("16:9");
    assert.equal(saved.aspectRatio, "16:9");
    assert.equal(canvas.width, 2560);
    assert.equal(canvas.height, 1440);
    assert.equal(game.ui.margin, 106);
    assert.deepEqual(views, [
        [640, 480],
        [853, 480],
    ]);
});

test("Revolution switches graphics without committing pending audio changes", () => {
    const game = new RevolutionGame(null, { definition: config });
    const ui = Object.create(RevolutionInterface.prototype);
    ui.originalImages = new Map();
    ui.enhancedImages = new Map();
    ui.enhancedLetters = new Map();
    ui.enhancedIcons = {};
    ui.enhancements = {};
    ui.drawMenu = () => {};
    game.ui = ui;
    game.gl = { isContextLost: () => false };
    let saved;
    game.preferences = {
        save: (value) => {
            saved = value;
        },
    };
    assert.equal(game.enhancedGraphics, true);
    game.screen = Screen.AUDIO;
    game.originalVolumes = { ...game.volumes };
    game.volumes.music = 0;
    game.setEnhancedGraphics(false);
    assert.equal(saved.enhancedGraphics, false);
    assert.equal(saved.music, game.originalVolumes.music);
    assert.equal(ui.images, ui.originalImages);
    assert.equal(ui.statusIcons, null);
    assert.equal(ui.letters, null);
    game.setEnhancedGraphics(true);
    assert.equal(saved.enhancedGraphics, true);
    assert.equal(ui.images, ui.enhancedImages);
    assert.equal(ui.statusIcons, ui.enhancedIcons);
    assert.equal(ui.letters, ui.enhancedLetters);
});

test("Revolution respects a saved language before matching browser preferences", () => {
    const game = new RevolutionGame(null, { definition: config });
    const browser = { languages: ["pt-BR", "es-MX", "fr"], language: "pt-BR" };
    game.selectInitialLanguage(undefined, browser);
    assert.equal(config.locales[game.language].code, "es");
    let settings;
    game.preferences = {
        save(value) {
            settings = value;
        },
    };
    game.savePreferences();
    assert.equal(settings.language, undefined);
    game.selectInitialLanguage(0, browser);
    assert.equal(config.locales[game.language].code, "en");
    game.savePreferences();
    assert.equal(settings.language, 0);
    game.selectInitialLanguage(99, { languages: [], language: "DE-at" });
    assert.equal(config.locales[game.language].code, "de");
    game.selectInitialLanguage(null, { languages: ["ja", "pt"] });
    assert.equal(config.locales[game.language].code, "en");
});

const loadLanguages = () =>
    Promise.all(config.locales.map(async ({ url }) => JSON.parse(await readFile(url, "utf8"))));

test("Revolution only asks to start over when there is progress to lose", async () => {
    const game = new RevolutionGame(null, { definition: config });
    game.languages = await loadLanguages();
    game.language = 0;
    game.show = (screen) => {
        game.screen = screen;
    };

    game.states = ["available", "locked"];
    const fresh = game.mainMenuItems();
    assert.equal(fresh[0].label, game.strings.newGame);
    fresh[0].activate();
    assert.equal(game.screen, Screen.MAP);

    game.states = ["available", "cleared"];
    const saved = game.mainMenuItems();
    assert.equal(saved[0].label, game.strings.currentGame);
    assert.equal(saved[1].label, game.strings.newGame);
    saved[1].activate();
    assert.equal(game.screen, Screen.NEW);
});

test("Revolution translations cover the same menus and campaign", async () => {
    const languages = await loadLanguages();
    const [english] = languages;
    assert.equal(Object.keys(english.levels).length, 102);
    for (const language of languages) {
        assert.deepEqual(Object.keys(language).sort(), Object.keys(english).sort());
        assert.deepEqual(Object.keys(language.levels).sort(), Object.keys(english.levels).sort());
    }
    assert.equal(languages[4].veryHard, "Muy difícil");
    assert.equal(languages[4].newGame, "Comenzar partida nueva");
    assert.equal(
        languages[4].confirmNewGame,
        "Comenzar una nueva partida\neliminará el progreso actual. ¿Continuar?",
    );
});

const hoboURL = new URL("../src/engines/revolution/assets/fonts/hobo.json", import.meta.url);

test("Hobo covers the campaign and all five languages with native punctuation", async () => {
    const metrics = JSON.parse(await readFile(hoboURL, "utf8"));
    const glyphs = hoboGlyphs(metrics, []);
    const png = await readFile(new URL("hobo.png", hoboURL));
    assert.equal(png.readUInt32BE(16), metrics.atlas.width);
    assert.equal(png.readUInt32BE(20), metrics.atlas.height);
    const characters = new Set("0123456789:¿¡&");
    for (const { levels, ...texts } of await loadLanguages()) {
        for (const value of [...Object.values(texts), ...Object.values(levels)]) {
            for (const c of value) if (c !== "\n") characters.add(c);
        }
    }
    for (const c of characters) {
        const glyph = glyphs.get(c);
        assert.ok(glyph?.width > 0, c);
        if (c === " ") continue;
        const { x, y, width, height } = glyph.source;
        assert.ok(x >= 0 && x + width <= metrics.atlas.width, c);
        assert.ok(y >= 0 && y + height <= metrics.atlas.height, c);
    }
    assert.notDeepEqual(glyphs.get("¿").source, glyphs.get("?").source);
    assert.notDeepEqual(glyphs.get("¡").source, glyphs.get("!").source);
});

test(
    "Hobo preserves the original advances, including half-size HUD counters",
    { skip: !existsSync(new URL("interface.gz", config.assetsURL)) },
    async () => {
        const levels = readLevelMap(await load("levelmap.dat"));
        const art = readInterface(gunzipSync(await load("interface.gz")), levels);
        const metrics = JSON.parse(await readFile(hoboURL, "utf8"));
        const ui = Object.assign(Object.create(RevolutionInterface.prototype), {
            art,
            images: art.images,
            batch: { draw() {} },
        });
        const hobo = Object.assign(Object.create(RevolutionInterface.prototype), ui, {
            letters: hoboGlyphs(metrics, art.glyphs),
        });
        // Only shared characters have a legacy advance. Translations may
        // now also use symbols that were missing from the Windows font.
        for (const c of hobo.letters.keys()) {
            const [original] = ui.glyphs(c);
            if (original.width && (c === " " || original !== art.glyphs[0])) {
                assert.equal(hobo.text(c, 320, 0), ui.text(c, 320, 0), c);
            }
        }
        assert.ok(hobo.text("&", 320, 0) > 0);
        for (const count of ["01", "10", "99"]) {
            const args = [count, 66, 20, undefined, "left", 0.5];
            assert.equal(hobo.text(...args), ui.text(...args));
        }
    },
);

test("Revolution interface labels have no missing text or extra spaces", async () => {
    for (const language of await loadLanguages()) {
        for (const [key, text] of Object.entries(language)) {
            if (key === "levels" || key === "empty") continue;
            const label = language.languageName + " / " + key;
            assert.ok(text.trim(), label);
            assert.equal(text, text.trim(), label);
        }
    }
});

test(
    "Revolution wraps the new game warning above the choices in each language",
    { skip: !existsSync(new URL("interface.gz", config.assetsURL)) },
    async () => {
        const levels = readLevelMap(await load("levelmap.dat"));
        const art = readInterface(gunzipSync(await load("interface.gz")), levels);
        const ui = Object.create(RevolutionInterface.prototype);
        ui.art = art;
        for (const { confirmNewGame } of await loadLanguages()) {
            const lines = ui.wrapText(confirmNewGame, 600);
            assert.equal(lines.join(" "), confirmNewGame.replaceAll("\n", " "));
            for (const line of lines) {
                const width = ui.glyphs(line).reduce((sum, glyph) => sum + glyph.width, 0);
                assert.ok(width <= 600, line);
            }
        }
    },
);

test(
    "Revolution uses the original mask, links and save indices for all nodes",
    { skip: !existsSync(new URL("interface.gz", config.assetsURL)) },
    async () => {
        const levels = readLevelMap(await load("levelmap.dat"));
        const art = readInterface(gunzipSync(await load("interface.gz")), levels);
        const { nodes, nodeAt, icons } = art;
        const languages = await loadLanguages();
        assert.equal(nodes.length, 102);
        assert.equal(new Set(nodes.map((n) => n.index)).size, 102);
        assert.equal(icons.length, 10);
        for (const [i, n] of nodes.entries()) {
            assert.equal(nodeAt(n.x, n.y), i);
            assert.ok(languages.every((l) => l.levels[levels[n.index].id]));
        }
        const ui = Object.assign(Object.create(RevolutionInterface.prototype), { art });
        for (const margin of [0, 106]) {
            ui.margin = margin;
            const centerX = margin === 0 ? 328 : 360;
            for (const enhanced of [false, true]) {
                ui.setEnhanced(enhanced);
                for (const [i, n] of nodes.entries()) {
                    const x = enhanced ? centerX + (n.x - 392) * 0.9 + (n.required ? 4 : 0) : n.x;
                    const y = enhanced ? 238 + (n.y - 238) * 0.9 : n.y;
                    assert.equal(ui.mapNodeAt(margin + x, y), i);
                    if (enhanced && n.required) {
                        for (let dx = -17; dx <= 17; dx++) {
                            const hit = ui.mapNodeAt(margin + x + (dx + 0.5) * 0.9, y + 0.45);
                            assert.equal(hit, nodeAt(n.x + dx, n.y));
                        }
                    }
                }
            }
        }
        assert.equal(nodeAt(-1, 238), -1);
        assert.equal(nodeAt(0, 0), -1);
        assert.equal(nodes[11].index, 95);
        const start = campaignStates(nodes, {});
        assert.deepEqual(start.slice(0, 3), ["available", "available", "available"]);
        assert.ok(start.slice(3).every((s) => s === "locked"));
        const next = campaignStates(nodes, { 0: 1, 95: 2 });
        assert.deepEqual(next.slice(0, 6), [
            "cleared",
            "available",
            "available",
            "available",
            "available",
            "locked",
        ]);
        assert.equal(next[11], "cleared");
        assert.equal(next[16], "available");
        assert.equal(next[17], "available");
    },
);

test("Revolution only plays the ending once per campaign", () => {
    const values = new Map();
    const storage = { getItem: (k) => values.get(k), setItem: (k, v) => values.set(k, v) };
    recordRescue(config.id, 95, 3, storage);
    assert.ok(markEndingPlayed(config.id, storage));
    recordRescue(config.id, 95, 4, storage);
    assert.ok(!markEndingPlayed(config.id, storage));
    resetRescues(config.id, storage);
    assert.deepEqual(JSON.parse(values.get("js-lemmings.progress.revolution")), {
        version: 1,
        best: {},
    });
});

test(
    "Revolution nuke stops releases and staggers explosions after five seconds",
    { skip },
    async () => {
        const sim = new Simulation(...(await loadStage(1)));
        const sounds = [];
        sim.sound = (n) => sounds.push(n);
        const [hatch] = sim.hatches;
        sim.advance(hatch.firstRelease + hatch.interval + 0.01);
        sim.nuke();
        sim.advance(4.99);
        assert.equal(sim.released, 2);
        assert.ok(sim.lemmings.every((a) => a.action !== Action.EXPLODE));
        sim.advance(0.02);
        assert.equal(sim.lemmings[0].action, Action.EXPLODE);
        assert.notEqual(sim.lemmings[1].action, Action.EXPLODE);
        sim.advance(0.05);
        assert.equal(sim.lemmings[1].action, Action.EXPLODE);
        sim.advance(2);
        assert.ok(sim.finished);
        assert.deepEqual(sounds, ["explode", "explode"]);
    },
);
