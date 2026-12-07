import assert from "node:assert/strict";
import { test } from "node:test";

import tables from "../src/games/lemmings/tables.generated.mjs";
import { Lemming } from "../src/engines/classic/engine/lemming.mjs";
import { Renderer } from "../src/engines/classic/graphics/renderer.mjs";
import { Surface } from "../src/graphics/surface.mjs";

import { definition, createGame, main } from "./helpers.mjs";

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

test("the DOS arrow matches Microsoft's masks and hotspot without marking transition snapshots", () => {
    // Independent transcription of Figure 6-3, p. 92, Microsoft Mouse reference (1991).
    const screenMask = [
        0x9fff, 0x8fff, 0x87ff, 0x83ff, 0x81ff, 0x80ff, 0x807f, 0x803f, 0x801f, 0x800f, 0x80ff,
        0x887f, 0x987f, 0xfc3f, 0xfc3f, 0xfe3f,
    ];
    const cursorMask = [
        0x0000, 0x2000, 0x3000, 0x3800, 0x3c00, 0x3e00, 0x3f00, 0x3f80, 0x3fc0, 0x3e00, 0x3600,
        0x2300, 0x0300, 0x0180, 0x0180, 0x0000,
    ];
    const previousImageData = globalThis.ImageData;
    globalThis.ImageData = class {
        constructor(data, width, height) {
            Object.assign(this, { data, width, height });
        }
    };
    try {
        const writes = [];
        const renderer = Object.assign(Object.create(Renderer.prototype), {
            surface: new Surface(40, 30),
            context: { putImageData: (...args) => writes.push(args) },
            menuPointer: () => ({ x: 2, y: 3 }),
            fade: { apply: (surface) => surface.rect(0, 0, 40, 30, [25, 50, 75]) },
        });
        renderer.present();
        const background = renderer.surface.rgba.slice();
        const [arrow, x, y] = writes[1];
        assert.deepEqual([x, y, arrow.width, arrow.height], [2, 4, 16, 16]);
        const pixel = (px, py) =>
            Array.from(arrow.data.slice((py * 16 + px) * 4, (py * 16 + px) * 4 + 4));
        for (let py = 0; py < 16; py++) {
            for (let px = 0; px < 16; px++) {
                const bit = 0x8000 >> px;
                const expected = [25, 50, 75].map(
                    (value) =>
                        (screenMask[py] & bit ? value : 0) ^ (cursorMask[py] & bit ? 255 : 0),
                );
                assert.deepEqual(pixel(px, py), [...expected, 255], `DOS arrow pixel ${px},${py}`);
            }
        }
        assert.deepEqual(writes[0][0].data, background);
        assert.deepEqual(renderer.surface.rgba, background);

        renderer.menuPointer = () => ({ x: 38, y: 28 });
        renderer.present();
        assert.deepEqual(writes[2][0].data, background);
        assert.deepEqual([writes[3][0].width, writes[3][0].height], [2, 1]);
        assert.deepEqual(Array.from(writes[3][0].data), [25, 50, 75, 255, 0, 0, 0, 255]);
        for (const pointer of [
            null,
            { x: -1, y: 0 },
            { x: 40, y: 0 },
            { x: 0, y: 30 },
            { x: 0, y: 29 },
        ]) {
            renderer.menuPointer = () => pointer;
            const count = writes.length;
            renderer.present();
            assert.equal(writes.length, count + 1);
        }
    } finally {
        if (previousImageData === undefined) delete globalThis.ImageData;
        else globalThis.ImageData = previousImageData;
    }
});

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
                    { surface, tables },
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
    const view = new Renderer(
        { width: 320, height: 200, getContext: () => ({}) },
        main,
        definition,
    );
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
