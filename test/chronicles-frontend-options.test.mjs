import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import layout from "../src/games/the-lemmings-chronicles/frontend-data.mjs";
import {
    ChroniclesPreferences,
    CHRONICLES_POINTER_SENSITIVITIES,
} from "../src/engines/chronicles/progress.mjs";
import { ChroniclesOptionsScreen } from "../src/engines/chronicles/frontend/options.mjs";
import { ChroniclesSaveScreen } from "../src/engines/chronicles/frontend/saves.mjs";
import { ChroniclesProgress } from "../src/engines/chronicles/progress.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-options.json", import.meta.url)),
);
const storage = () => {
    const values = new Map();
    return {
        getItem: (key) => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, value),
    };
};

test("options retain original buttons and seven mouse-slider positions", () => {
    const preferences = new ChroniclesPreferences({ storage: storage() });
    const screen = new ChroniclesOptionsScreen(null, null, layout, preferences);
    for (const { draws, ...values } of reference.states) {
        Object.assign(screen.value, values);
        // Original 2296 emits the right sensitivity arrow before the left one.
        assert.deepEqual(screen.buttonDraws(), draws);
    }
    for (const { speed, draws } of reference.sliders) {
        screen.value.pointerSensitivity = CHRONICLES_POINTER_SENSITIVITIES[speed];
        assert.deepEqual(screen.sliderDraws(), draws);
    }
});

test("options keep drafts separate and persist only the original OK path", () => {
    const saved = storage(),
        preferences = new ChroniclesPreferences({ storage: saved });
    const screen = new ChroniclesOptionsScreen(null, null, layout, preferences);
    screen.move({ x: 30, y: 120 });
    screen.press();
    assert.equal(screen.value.adults, true);
    assert.equal(preferences.value.adults, false);
    screen.key({ code: "Escape" });
    assert.equal(new ChroniclesPreferences({ storage: saved }).value.adults, false);
    screen.request = null;
    screen.move({ x: 270, y: 185 });
    screen.press();
    assert.equal(new ChroniclesPreferences({ storage: saved }).value.adults, true);
});

test("save fields create, cancel and restore named campaigns", () => {
    const progress = new ChroniclesProgress({ storage: storage() });
    progress.recordResult(2, 1, 19);
    const screen = new ChroniclesSaveScreen(null, null, null, progress);
    screen.move({ x: 170, y: 30 });
    screen.press();
    assert.equal(screen.editing, 0);
    for (const key of "MY GAME") screen.key({ key });
    screen.key({ code: "Escape" });
    assert.equal(progress.slots[0], null);
    screen.press();
    for (const key of "MY GAME") screen.key({ key });
    screen.key({ code: "Enter" });
    assert.equal(progress.slots[0].name, "MY GAME");
    assert.deepEqual(screen.request, { type: "title" });
    progress.resetCampaign();
    screen.request = null;
    screen.move({ x: 20, y: 30 });
    screen.press();
    assert.equal(progress.campaign.level(2, 1), 19);
    assert.deepEqual(screen.request, { type: "title" });
});
