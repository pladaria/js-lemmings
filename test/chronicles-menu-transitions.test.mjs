import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesFrontend } from "../src/engines/chronicles/frontend/controller.mjs";
import { chroniclesMenuUsesFade } from "../src/engines/chronicles/frontend/transition.mjs";
import { FrontendFadeDirection as Fade } from "../src/engines/chronicles/frontend/palettes.mjs";
import { ChroniclesResources } from "../src/engines/chronicles/assets/resources.mjs";
import { ChroniclesProgress, ChroniclesPreferences } from "../src/engines/chronicles/progress.mjs";
import layout from "../src/games/the-lemmings-chronicles/frontend-data.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-menu-transitions.json", import.meta.url)),
);

test("menu palette transition policy matches all 28 original scene-entry routes", () => {
    const normalize = (state) => (state === "smap" ? "map" : state);
    for (const entry of reference.cases) {
        assert.equal(
            chroniclesMenuUsesFade(normalize(entry.previous), normalize(entry.next)),
            entry.events.some(([direction]) => direction === "in"),
            JSON.stringify(entry),
        );
    }
});

test("menu fades freeze figures and input; overlays retain the title palette", async () => {
    const resources = new ChroniclesResources(
        { assetsURL: new URL("../assets/the-lemmings-chronicles/", import.meta.url) },
        { fetch: async (url) => ({ ok: true, arrayBuffer: () => readFile(url) }) },
    );
    const storage = { getItem: () => null, setItem() {} };
    const preferences = new ChroniclesPreferences({ storage });
    const frontend = new ChroniclesFrontend(
        resources,
        layout,
        new ChroniclesProgress({ storage }),
        preferences,
    );
    const settle = () => {
        for (let count = 0; frontend.transition; count++) {
            assert.ok(count < 200);
            frontend.step();
        }
    };
    try {
        await frontend.start();
        assert.equal(frontend.transition.direction, Fade.IN);
        assert.ok(frontend.render().palette.every((component) => component === 0));
        frontend.key({ code: "F3" });
        settle();
        assert.equal(frontend.scene.animation.tick, 0);
        assert.equal(frontend.scene.animation.action, null);
        for (let retrace = 1; retrace < 4; retrace++) frontend.step();
        assert.equal(frontend.scene.animation.tick, 0);
        frontend.step();
        assert.equal(frontend.scene.animation.tick, 1);
        await frontend.show({ type: "options" });
        assert.equal(frontend.transition, null);
        frontend.key({ code: "Escape" });
        frontend.step();
        await frontend.pending;
        assert.equal(frontend.state, "title");
        assert.equal(frontend.transition, null);
        const outgoing = frontend.scene.render();
        preferences.update({ svgaMap: true });
        await frontend.show({ type: "map" });
        assert.equal(frontend.transition.direction, Fade.OUT);
        assert.deepEqual(frontend.render().pixels, outgoing.pixels);
        frontend.key({ code: "Digit3" });
        frontend.press();
        while (frontend.transition.direction === Fade.OUT) frontend.step();
        assert.deepEqual([frontend.render().width, frontend.render().height], [640, 480]);
        assert.ok(frontend.render().palette.every((component) => component === 0));
        assert.equal(frontend.scene.request, null);
        settle();
        frontend.key({ code: "Digit3" });
        frontend.step();
        await frontend.pending;
        assert.equal(frontend.state, "tribe");
        assert.equal(frontend.transition.direction, Fade.OUT);
    } finally {
        frontend.destroy();
        resources.destroy();
    }
});
