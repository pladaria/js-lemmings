import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import layout from "../src/games/the-lemmings-chronicles/frontend-data.mjs";
import { ChroniclesResources } from "../src/engines/chronicles/assets/resources.mjs";
import { ChroniclesProgress, ChroniclesPreferences } from "../src/engines/chronicles/progress.mjs";
import { ChroniclesFrontend } from "../src/engines/chronicles/frontend/controller.mjs";

function fixture() {
    const values = new Map(),
        storage = {
            getItem: (key) => values.get(key) ?? null,
            setItem: (key, value) => values.set(key, value),
        };
    const resources = new ChroniclesResources(
        { assetsURL: new URL("../assets/the-lemmings-chronicles/", import.meta.url) },
        { fetch: async (url) => ({ ok: true, arrayBuffer: () => readFile(url) }) },
    );
    const progress = new ChroniclesProgress({ storage }),
        preferences = new ChroniclesPreferences({ storage });
    const levels = [],
        tutorial = [],
        exits = [];
    const frontend = new ChroniclesFrontend(resources, layout, progress, preferences, {
        onLevel: (selection) => levels.push(selection),
        onTutorial: (selection) => tutorial.push(selection),
        onExit: () => exits.push(true),
    });
    const settle = () => {
        for (let count = 0; frontend.transition; count++) {
            assert.ok(count < 200, "frontend palette transition must terminate");
            frontend.step();
        }
    };
    const start = frontend.start.bind(frontend);
    frontend.start = async () => {
        await start();
        settle();
    };
    const show = frontend.show.bind(frontend);
    frontend.show = async (request) => {
        await show(request);
        settle();
    };
    const step = async () => {
        frontend.step();
        await frontend.pending;
    };
    return { frontend, resources, progress, preferences, levels, tutorial, exits, step };
}

test("native menus connect to tribe selection and level population", async () => {
    const { frontend, resources, progress, preferences, levels, exits, step } = fixture();
    try {
        progress.recordResult(2, 1, 18);
        await frontend.start();
        assert.equal(frontend.state, "title");
        assert.equal(frontend.render().height, 240);
        frontend.key({ code: "Escape" });
        assert.equal(exits.length, 1);
        frontend.key({ code: "F3" });
        await step();
        assert.equal(frontend.state, "options");
        frontend.move({ x: 30, y: 120 });
        frontend.press();
        assert.equal(preferences.value.adults, false);
        frontend.key({ code: "Escape" });
        await step();
        assert.equal(frontend.state, "title");
        preferences.update({ svgaMap: true });
        frontend.key({ code: "F2" });
        const mapRetraces = layout.titlePaths.map.length * 4;
        for (let retrace = 1; retrace < mapRetraces; retrace++) await step();
        assert.equal(frontend.state, "title");
        await step();
        assert.equal(frontend.state, "map");
        assert.deepEqual([frontend.render().width, frontend.render().height], [640, 480]);
        frontend.key({ code: "Digit2" });
        await step();
        assert.equal(frontend.state, "tribe");
        assert.equal(frontend.render().height, 240);
        assert.equal(frontend.scene.selectedLevel, 2);
        const region = layout.tribes[2].regions[3];
        frontend.move({ x: (region[0] + region[4]) / 2, y: (region[1] + region[5]) / 2 });
        frontend.press();
        await step();
        assert.deepEqual(levels, [{ tribe: 2, level: 2, id: 102, population: 18, adults: false }]);
        assert.equal(frontend.render(), null);
    } finally {
        frontend.destroy();
        resources.destroy();
    }
});

test("load/save sheet persists names and active progress", async () => {
    const { frontend, resources, progress, step, tutorial } = fixture();
    try {
        await frontend.start();
        frontend.key({ code: "F4" });
        await step();
        assert.equal(frontend.state, "slots");
        assert.equal(frontend.render().height, 240);
        frontend.move({ x: 170, y: 30 });
        frontend.press();
        for (const key of "MY GAME") frontend.key({ key });
        assert.equal(frontend.render().pixels.length, 76800);
        frontend.key({ code: "Enter" });
        await step();
        assert.equal(frontend.state, "title");
        assert.equal(progress.slots[0].name, "MY GAME");
        frontend.key({ code: "KeyP" });
        await step();
        assert.deepEqual(tutorial, [{ id: 990, population: 10 }]);
    } finally {
        frontend.destroy();
        resources.destroy();
    }
});

test("frontend CURS images and hotspot match original title and map cursor calls", async () => {
    const reference = JSON.parse(
        await readFile(new URL("fixtures/chronicles-frontend-cursor.json", import.meta.url)),
    );
    const h = fixture();
    await h.frontend.start();
    const draw = h.frontend.art.draw.bind(h.frontend.art);
    let draws = [];
    h.frontend.art.draw = (frame, command) => {
        if (command[0] === "curs") draws.push(command);
        draw(frame, command);
    };
    let previous = null;
    for (const { mode, exiting, x, y, draws: expected } of reference.cases) {
        const signature = `${mode}:${exiting}`;
        if (signature !== previous) {
            h.preferences.update({ svgaMap: mode === 4 });
            await h.frontend.show({ type: mode === 1 ? "title" : "map" });
            if (exiting) h.frontend.scene.animation.start("exit");
            previous = signature;
        }
        h.frontend.move({ x, y });
        draws = [];
        h.frontend.render();
        assert.deepEqual(draws, expected);
    }
    h.frontend.move(null);
    draws = [];
    h.frontend.render();
    assert.deepEqual(draws, [], "outside the canvas the browser keeps its own cursor");
    h.frontend.destroy();
    h.resources.destroy();
});
