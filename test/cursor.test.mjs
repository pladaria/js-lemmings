import assert from "node:assert/strict";
import { test } from "node:test";

import tables from "../src/assets/tables.generated.mjs";
import { Lemming } from "../src/engine/lemming.mjs";
import { Renderer, Surface } from "../src/graphics/renderer.mjs";

import { createGame, main } from "./helpers.mjs";

// Independent transcriptions of the original 16x16 patterns at DS:52bc and DS:531c.
// Dots preserve the background; '+' adds the green palette bit without clearing other bits.
const originals = {
    crosshair: [
        "................",
        ".......32.......",
        "................",
        ".......32.......",
        "................",
        ".......32.......",
        "................",
        ".2.2.2.11.3.3.3.",
        ".3.3.3.11.2.2.2.",
        "................",
        ".......23.......",
        "................",
        ".......23.......",
        "................",
        ".......23.......",
        "................",
    ],
    selected: [
        "................",
        ".2233..11..3322.",
        ".2............2.",
        ".3............3.",
        ".3............3.",
        "................",
        "................",
        ".1............1.",
        ".1............1.",
        "................",
        "................",
        ".3............3.",
        ".3............3.",
        ".+............+.",
        ".2233..11..3322.",
        "................",
    ],
};

test("cursor shapes, palette colors, hotspot and clipping match the original patterns", () => {
    assert.deepEqual(tables.cursorShapes, originals);
    const palette = Array.from({ length: 16 }, (_, index) => [index * 17, index * 11, index * 7]);
    for (const [name, shape] of Object.entries(originals)) {
        for (const pointer of [
            { x: 10, y: 10 },
            { x: 0, y: 0 },
            { x: 19, y: 19 },
        ]) {
            for (let background = 0; background < 16; background++) {
                const surface = new Surface(20, 20);
                surface.rect(0, 0, 20, 20, palette[background]);
                Renderer.prototype.drawCursor.call(
                    { surface },
                    pointer,
                    name === "selected",
                    palette,
                );
                for (let y = 0; y < 20; y++) {
                    for (let x = 0; x < 20; x++) {
                        const symbol = shape[y - pointer.y + 8]?.[x - pointer.x + 8];
                        const color =
                            symbol === "+"
                                ? background | 2
                                : symbol === undefined || symbol === "."
                                  ? background
                                  : Number(symbol);
                        const pixel = (y * 20 + x) * 4;
                        assert.deepEqual(
                            Array.from(surface.rgba.subarray(pixel, pixel + 4)),
                            [...palette[color], 255],
                            `${name} at ${x},${y}, background ${background}`,
                        );
                    }
                }
            }
        }
    }
});

test("the game switches to the selected cursor using the same lemming and input filters", async () => {
    const game = await createGame(0);
    const lemming = new Lemming(0, game.view + 160, 100);
    lemming.state = "walking";
    game.lemmings.push(lemming);
    const view = new Renderer({ width: 320, height: 200, getContext: () => ({}) }, main);
    view.present = () => {};
    const choices = [];
    view.drawCursor = (pointer, selected, palette) => choices.push({ selected, palette });
    const pointer = { x: 160, y: 96, walkersOnly: false, direction: 0 };
    view.game(game, pointer);
    assert.equal(choices.at(-1).selected, lemming);
    assert.equal(choices.at(-1).palette, game.palette);

    view.game(game, { ...pointer, x: 200 });
    assert.equal(choices.at(-1).selected, null);
    view.game(game, { ...pointer, direction: -1 });
    assert.equal(choices.at(-1).selected, null);
    view.game(game, { ...pointer, direction: 1 });
    assert.equal(choices.at(-1).selected, lemming);

    lemming.state = "building";
    view.game(game, { ...pointer, walkersOnly: true });
    assert.equal(choices.at(-1).selected, null);
    view.game(game, pointer);
    assert.equal(choices.at(-1).selected, lemming);
    view.game(game, { ...pointer, y: 185 });
    assert.equal(choices.at(-1).selected, null);

    const before = choices.length;
    for (const outside of [
        { x: -1, y: 96 },
        { x: 320, y: 96 },
        { x: 160, y: -1 },
    ])
        view.game(game, outside);
    assert.equal(choices.length, before);
});
