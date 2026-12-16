import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
    CREDITS_DURATION,
    creditsFrame,
    layoutCredits,
} from "../src/engines/revolution/rendering/credits.mjs";
import config from "../src/games/revolution/configuration.mjs";
import { RevolutionGame } from "../src/engines/revolution/game.mjs";
import { Screen } from "../src/engines/revolution/rendering/interface.mjs";

test("Revolution reproduces the opening fades and final black pause at the AVI cues", () => {
    const frame = (n) => creditsFrame(n / 25);
    for (const [name, first, last] of [
        ["legal", 3, 128],
        ["take2", 129, 254],
        ["tarantula", 255, 380],
        ["psygnosis", 381, 506],
        ["roll", 507, 1606],
    ]) {
        assert.ok(frame(first).opacity < 1e-10);
        assert.equal(frame(first + 1).name, name);
        assert.ok(frame(first + 15).opacity > 1 - 1e-10);
        assert.ok(frame(last - 15).opacity > 1 - 1e-10);
        assert.ok(Math.abs(frame(last - 1).opacity - 1 / 15) < 1e-10);
        assert.ok(frame(last).opacity < 1e-10);
    }
    assert.equal(frame(1634).name, "black");
    assert.equal(CREDITS_DURATION, 65.4);
});

test("Revolution preserves glyph proportions and the timing of all 81 credit lines", async () => {
    const json = async (url) => JSON.parse(await readFile(url, "utf8"));
    const font = (name) =>
        json(new URL("../src/engines/revolution/assets/fonts/" + name + ".json", import.meta.url));
    const { legal, roll } = layoutCredits(
        await json(config.creditsURL),
        await font("pt-serif"),
        await font("roboto"),
    );
    assert.deepEqual(
        legal.map((line) => line.baseline),
        [189, 213, 316, 333],
    );
    assert.equal(roll.length, 81);
    for (const { glyphs } of [...legal, ...roll]) {
        assert.ok(glyphs.length);
        for (const { x, y, width, height, source } of glyphs) {
            assert.ok(Math.abs(width / source.width - height / source.height) < 1e-10);
            assert.ok(x >= 0 && x + width <= 640);
            assert.ok(Number.isFinite(y) && width > 0 && height > 0);
        }
    }
    assert.equal(creditsFrame(21).scroll, 360);
    assert.ok(Math.abs(creditsFrame(21.05).scroll - 355.5) < 1e-8);
    // Compare baselines at 23, 37.4, 51.8 and 62.6 seconds in CREDITS.AVI.
    for (const [index, time, y] of [
        [0, 23, 198],
        [29, 37.4, 298],
        [50, 51.8, 85],
        [80, 62.6, 90],
    ]) {
        assert.equal(Math.round(creditsFrame(time).scroll + roll[index].baseline), y);
    }
});

test("Revolution skips the opening with the movie controls and releases its textures", (t) => {
    const canceled = [];
    globalThis.cancelAnimationFrame = (id) => canceled.push(id);
    t.after(() => delete globalThis.cancelAnimationFrame);
    for (const input of ["Escape", "Enter", " ", "click"]) {
        const game = new RevolutionGame({ style: {} }, {});
        const events = [];
        game.screen = Screen.MOVIE;
        game.credits = { destroy: () => events.push("release") };
        game.afterMovie = () => events.push("frontend");
        game.movieFrame = input;
        if (input === "Escape") game.back();
        else if (input === "click") game.menuPointer(10, 10, true);
        else game.menuKey(input);
        assert.equal(canceled.at(-1), input);
        assert.deepEqual(events, ["release", "frontend"]);
        assert.equal(game.credits, null);
    }
});
