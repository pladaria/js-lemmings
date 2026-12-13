import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import layout from "../src/games/the-lemmings-chronicles/frontend-data.mjs";
import {
    ChroniclesTitleAnimation,
    ChroniclesTitleScreen,
} from "../src/engines/chronicles/frontend/title.mjs";
import { ChroniclesFrontendArt } from "../src/engines/chronicles/graphics/frontend.mjs";
import { ChroniclesResources } from "../src/engines/chronicles/assets/resources.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-title.json", import.meta.url)),
);
const signed = (value) => (value >= 32768 ? value - 65536 : value);
const normalize = (draws) =>
    draws.map(([bank, frame, x, y, width, height]) => [
        bank,
        frame,
        signed(x),
        signed(y),
        width,
        height,
    ]);

function advanceBoatFrame(screen) {
    for (let retrace = 1; retrace < 4; retrace++) assert.equal(screen.step(), undefined);
    return screen.step();
}

test("title idle DEL indices and drawing order match 105 original frontend updates", () => {
    const screen = new ChroniclesTitleScreen(null, null, layout);
    for (const expected of reference.idle)
        assert.deepEqual(advanceBoatFrame(screen), { draws: expected, sounds: [] });
});

test("all five title departures retain original frames, waypoints, sounds and duration", () => {
    for (const [mode, action] of [
        [1, "classic"],
        [2, "egyptian"],
        [3, "shadow"],
        [4, "map"],
        [7, "exit"],
    ]) {
        const animation = new ChroniclesTitleAnimation(layout);
        assert.equal(animation.start(action), true);
        assert.equal(animation.start("map"), false);
        const frames = reference.transitions[mode].frames;
        for (let index = 0; index < frames.length; index++) {
            assert.equal(animation.request, null);
            const actual = animation.step();
            // ba5d is the level-entry population setter; it is not an audio effect.
            const expected = frames[index];
            assert.deepEqual(actual.draws, normalize(expected.draws), `${action}:${index}`);
            assert.deepEqual(
                actual.sounds,
                expected.sounds.filter((id) => id !== 20),
            );
        }
        assert.deepEqual(animation.request, { type: action });
    }
});

test("title figures and hints use original PCX/DEL artwork", async () => {
    const resources = new ChroniclesResources(
        { assetsURL: new URL("../assets/the-lemmings-chronicles/", import.meta.url) },
        { fetch: async (url) => ({ ok: true, arrayBuffer: () => readFile(url) }) },
    );
    try {
        const [picture, banks] = await Promise.all([
            resources.loadPicture("ark"),
            resources.loadFrontend(),
        ]);
        const art = new ChroniclesFrontendArt(banks);
        for (const action of ["classic", "egyptian", "shadow", "map", "exit"]) {
            const screen = new ChroniclesTitleScreen(picture, art, layout);
            screen.animation.start(action);
            for (const phase of layout.titlePaths[action].keys()) {
                advanceBoatFrame(screen);
                assert.equal(screen.animation.phase, phase + 1);
                const frame = screen.render();
                assert.deepEqual([frame.width, frame.height, frame.paletteBits], [320, 240, 6]);
                assert.deepEqual(frame.palette, picture.palette);
                assert.equal(frame.pixels.length, 76800);
                assert.notDeepEqual(frame.pixels, picture.pixels);
            }
        }
        const screen = new ChroniclesTitleScreen(picture, art, layout);
        screen.move({ x: 150, y: 100 });
        assert.equal(screen.hover.action, "map");
        assert.notDeepEqual(screen.render().pixels, picture.pixels);
        screen.press();
        assert.equal(screen.animation.action, "map");
    } finally {
        resources.destroy();
    }
});
