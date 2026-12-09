import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import definition from "../src/games/lemmings-2/configuration.mjs";
import { TribesResources } from "../src/engines/tribes/assets/resources.mjs";
import { TribesProgress, TribesPreferences } from "../src/engines/tribes/progress.mjs";
import { TribesTextGraphics } from "../src/engines/tribes/graphics/text.mjs";
import { createLevelOverview } from "../src/engines/tribes/graphics/overview.mjs";
import { createTribesScene } from "../src/engines/tribes/frontend/index.mjs";
import { gradeTribesResult } from "../src/engines/tribes/frontend/results.mjs";
import { mainMenuAction, tribeAtMapPoint } from "../src/engines/tribes/selection-screens.mjs";
import { TribesIntroScene } from "../src/engines/tribes/frontend/cinematic.mjs";
import { TribesAudio } from "../src/engines/tribes/audio.mjs";

const resources = new TribesResources(definition, {
    fetch: async (url) => ({
        ok: true,
        arrayBuffer: async () => new Uint8Array(await readFile(url)).buffer,
    }),
});

const art = await resources.loadInterface();
const text = new TribesTextGraphics(art, definition.tables);
const progress = new TribesProgress();
const preferences = new TribesPreferences();
const create = (name, data) =>
    createTribesScene(name, { resources, text, progress, preferences, data });
const click = (x, y) => ({ pointer: { x, y }, leftPressed: true, leftHeld: true });

test("all eight intro scenes retain their recorded durations and clean inherited backgrounds", async () => {
    const cues = [];
    const intro = await TribesIntroScene.load(resources, text, {
        playIntroEffect: (id) => cues.push(id),
    });
    const chapterStarts = [];
    let previous = -1;
    let background = null;
    let action = null;
    let ticks = 0;
    while (!action && ticks < 15000) {
        if (intro.chapter !== previous) {
            chapterStarts.push(ticks);
            if (intro.chapter === 3 || intro.chapter === 4)
                assert.deepEqual(intro.background.pixels, background);
            previous = intro.chapter;
        }
        background = intro.background.pixels.slice();
        action = intro.step();
        ticks++;
    }
    assert.deepEqual(chapterStarts, [0, 3464, 6364, 7516, 8776, 10275, 12279, 12949]);
    assert.equal(ticks, 14443);
    assert.equal(cues.length, 187);
    assert.equal(new Set(cues).size, 22);
    assert.deepEqual(cues.slice(0, 7), [62, 62, 62, 62, 62, 62, 79]);
    assert.deepEqual(action, { screen: "menu" });
    const mono = await TribesIntroScene.load(resources, text, new TribesAudio(), { mono: true });
    for (let tick = 0; tick < 200; tick++) mono.step();
    for (let color = 0; color < 256; color++) {
        assert.equal(mono.palette[color * 3], mono.palette[color * 3 + 1]);
        assert.equal(mono.palette[color * 3], mono.palette[color * 3 + 2]);
    }
    assert.deepEqual(mono.step({ escape: true }), { screen: "menu" });
});

test("MENU.GAL inclusive button edges and MAP.GAL angular sectors keep their original order", () => {
    assert.equal(mainMenuAction(16, 127), "play");
    assert.equal(mainMenuAction(77, 148), "play");
    assert.equal(mainMenuAction(78, 148), null);
    assert.equal(mainMenuAction(121, 151), "intro");
    assert.equal(tribeAtMapPoint(175, 110), 12);
    assert.equal(tribeAtMapPoint(256, 146), 0);
    assert.equal(tribeAtMapPoint(256, 147), 6);
    assert.equal(tribeAtMapPoint(256, 230), 4);
    assert.equal(tribeAtMapPoint(56, 44), 9);
    assert.equal(tribeAtMapPoint(56, 43), 2);
    assert.equal(tribeAtMapPoint(156, 0), 8);
});

test("the frontend accepts menu actions after their original five-frame click delay", async () => {
    const menu = await create("menu");
    assert.equal(menu.step(click(40, 135)), null);
    for (let frame = 0; frame < 4; frame++) assert.equal(menu.step(), null);
    assert.deepEqual(menu.step(), { screen: "play" });
    assert.deepEqual(menu.step({ escape: true }), { screen: "exit" });
});

test("talisman awards wait for fire and credit Escape advances to the following chapter", async () => {
    const awards = await create("awards");
    for (let tick = 0; tick < 1000; tick++) assert.equal(awards.step(), null);
    assert.deepEqual(awards.step({ leftHeld: true }), { screen: "completion-check" });
    assert.deepEqual(awards.step({ escape: true }), { screen: "completion-check" });
    const credits = await create("credits-0");
    assert.deepEqual(credits.step({ escape: true }), { screen: "credits-1" });
    const last = await create("credits-4");
    assert.deepEqual(last.step({ escape: true }), { screen: "menu" });
});

test("ARK has one initial four-retrace sync, 99 four-retrace deltas and a seventy-retrace hold", async () => {
    const ark = await create("ark");
    for (let tick = 1; tick <= 469; tick++) {
        assert.equal(ark.step(), null);
        if (tick === 3) assert.ok(ark.palette.every((value) => value === 0));
        if (tick === 4) assert.deepEqual(ark.palette, ark.animation.palette);
        if (tick === 400) assert.equal(ark.frame, 100);
    }
    assert.deepEqual(ark.step(), { screen: "credits-0" });
});

test("briefing overviews use L2BS artwork and remain independent of terrain destruction", async () => {
    const world = await resources.loadLevel(0);
    const first = createLevelOverview(world);
    assert.equal(first.width, 40);
    assert.equal(first.height, 20);
    const cell = world.level.cells[world.terrain.columns * 2 + 1];
    assert.equal(first.pixels[0], world.style.smallBlocks[cell.block * 2] + 128);
    assert.equal(first.pixels[1], world.style.smallBlocks[cell.block * 2 + 1] + 128);
    world.terrain.pixels.fill(0);
    assert.deepEqual(createLevelOverview(world), first);
    const briefing = await create("briefing", {
        world,
        tribe: 0,
        level: 0,
        maximum: 0,
        population: 60,
        medal: 0,
    });
    assert.equal(briefing.step(click(180, 130)), null);
    assert.equal(briefing.loading, false);
    assert.equal(briefing.level, 0);
});

test("all 120 briefing titles match original DOS GAL line positions", async () => {
    const cases = JSON.parse(
        await readFile(new URL("./fixtures/tribes-text.json", import.meta.url), "utf8"),
    );
    assert.equal(cases.length, 120);
    for (const { level, input, expected } of cases) {
        const actual = [];
        const recorder = new TribesTextGraphics(art, definition.tables);
        recorder.draw = (_surface, text, x, y) => actual.push({ text, x, y });
        recorder.drawBox(null, input.text, input.x, input.y, input.width, {
            align: input.align,
        });
        assert.deepEqual(actual, expected, `Level ${level}: ${input.text}`);
    }
});

test("briefing uses the INFO.GAL title box and includes the TIME label", async () => {
    const world = await resources.loadLevel(0);
    const briefing = await create("briefing", {
        world,
        tribe: 0,
        level: 0,
        maximum: 0,
        population: 60,
        medal: 0,
    });
    const boxes = [];
    const lines = [];
    briefing.text = {
        drawBox: (_surface, text, x, y, width, options) =>
            boxes.push({ text, x, y, width, ...options }),
        draw: (_surface, text, x, y) => lines.push({ text, x, y }),
    };
    briefing.draw();
    assert.deepEqual(boxes, [
        {
            text: world.level.name,
            x: 162,
            y: 160,
            width: 140,
            align: "center",
        },
    ]);
    assert.equal(briefing.art.texts[52], "TIME");
    assert.ok(lines.some(({ text, x, y }) => text === "TIME" && x === 192 && y === 186));
});

test("results distinguish permitted losses, additional losses and extinction", () => {
    assert.deepEqual(gradeTribesResult(0, 60, 2), { medal: 0, message: 4 });
    assert.deepEqual(gradeTribesResult(58, 60, 2), { medal: 3, message: 22 });
    assert.deepEqual(gradeTribesResult(57, 60, 2), { medal: 2, message: 21 });
    assert.deepEqual(gradeTribesResult(28, 60, 2), { medal: 2, message: 15 });
    assert.deepEqual(gradeTribesResult(27, 60, 2), { medal: 1, message: 14 });
    assert.deepEqual(gradeTribesResult(1, 60, 2), { medal: 1, message: 9 });
});

test("Amiga frontend cues follow medal reveals, talisman landing and the completion map", async () => {
    const calls = [];
    const audio = {
        playFanfare: (medal) => calls.push(["fanfare", medal]),
        playEffect: (id) => calls.push(["effect", id]),
    };
    const result = await create("results", { saved: 60, population: 60, allowedLoss: 0 });
    result.age = 16;
    result.playAudio(audio);
    assert.deepEqual(calls, []);
    result.age = 17;
    result.playAudio(audio);
    assert.deepEqual(calls.pop(), ["fanfare", 3]);

    const complete = new TribesProgress();
    complete.campaign.records = complete.campaign.records.map(() => ({ saved: 60, medal: 3 }));
    const scene = (name, data) =>
        createTribesScene(name, {
            resources,
            text,
            progress: complete,
            preferences,
            data,
        });
    const award = await scene("awards", { tribe: 0 });
    award.age = award.flightStart;
    award.playAudio(audio);
    assert.deepEqual(calls, []);
    award.age += 81;
    award.playAudio(audio);
    assert.deepEqual(calls.pop(), ["fanfare", 3]);

    const map = await scene("tribes", { ending: "ark" });
    for (let age = 1; age <= 150; age++) {
        const action = map.step();
        map.playAudio(audio);
        if (age < 150) assert.equal(action, null);
        else assert.deepEqual(action, { screen: "ark" });
    }
    assert.deepEqual(calls, [["effect", 57]]);
});

test("practice permits a partial loadout, rejects duplicate skills and offers four original tribes", async () => {
    const practice = await create("practice");
    practice.step(click(1, 1));
    practice.step(click(1, 1));
    assert.deepEqual(practice.skills, [0, -1, -1, -1, -1, -1, -1, -1]);
    practice.step(click(65, 1));
    assert.equal(practice.skills[1], 2);
    practice.step(click(160, 190));
    assert.equal(practice.chooseTribe, true);
    practice.step(click(30, 180));
    assert.deepEqual(practice.step(), {
        screen: "practice-game",
        tribe: 10,
        skills: [1, 3, 0, 0, 0, 0, 0, 0],
    });
});

test("the original save editor supports insertion, deletion, a twenty-character limit and Escape", async () => {
    const save = await create("save");
    save.step(click(80, 26));
    assert.equal(save.editing, true);
    save.step({ keys: ["A", "B", "ArrowLeft", "C", "Delete", "Escape"] });
    assert.equal(save.names[0], "AC");
    assert.equal(save.editing, false);
    save.step(click(80, 42));
    save.step({ keys: [..."a".repeat(21)] });
    assert.equal(save.names[1], "a".repeat(20));
    assert.equal(save.editing, false);
});

test("every native frontend scene composes the original 320x200 indexed artwork", async () => {
    const world = await resources.loadLevel(0);
    for (const name of [
        "menu",
        "tribes",
        "preferences",
        "load",
        "save",
        "practice",
        "briefing",
        "results",
        "awards",
        "joystick",
        "tough",
        "credits-0",
        "credits-1",
        "credits-2",
        "credits-3",
        "credits-4",
        "ark",
    ]) {
        const scene = await create(
            name,
            name === "briefing"
                ? { world, tribe: 0, level: 0, maximum: 0, population: 60, medal: 0 }
                : { saved: 59, population: 60, allowedLoss: 0 },
        );
        for (let tick = 0; tick < 120; tick++) scene.step();
        const image = scene.draw();
        assert.equal(image.width, 320, name);
        assert.equal(image.height, 200, name);
        assert.ok(
            image.pixels.some((pixel) => pixel !== 0),
            name,
        );
        assert.equal(image.rgba(scene.palette).length, 256000, name);
    }
});
