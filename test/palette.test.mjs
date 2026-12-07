import assert from "node:assert/strict";
import { test } from "node:test";

import { readAnimations } from "../src/engines/classic/assets/animations.mjs";
import { readArchive } from "../src/engines/classic/assets/archive.mjs";
import { readSpecial } from "../src/engines/classic/assets/special.mjs";
import { PaletteFade } from "../src/graphics/palette-fade.mjs";
import { Surface } from "../src/graphics/surface.mjs";

import { createGame, main, repository } from "./helpers.mjs";

const rgb = (components) => Array.from(components, (value) => Math.round((value * 255) / 63));

test("special levels use their VGA palette for debris and every object frame", async () => {
    const base = await repository.loadGraphicsSet(0);
    const before = JSON.stringify(base.metadata.palette);
    const fixedColors = [
        [0, 0, 0],
        [16, 16, 56],
        [0, 44, 0],
        [60, 52, 52],
        [44, 44, 0],
        [60, 8, 8],
        [32, 32, 32],
    ];
    for (const index of [21, 43, 74, 111]) {
        const game = await createGame(index);
        const specialData = readArchive(
            await repository.read(`vgaspec${game.level.special - 1}.dat`),
        )[0].data;
        // Independent reference to the RGB copies in original routines 1a7b and 5377.
        const palette = Array.from({ length: 16 }, (_, color) => {
            if (color === 7 || color === 8) return rgb([31, 31, 0]);
            if (color < 7) return rgb(fixedColors[color]);
            const offset = (color - 8) * 3;
            return rgb(specialData.subarray(offset, offset + 3));
        });
        assert.deepEqual(game.palette, palette);
        const debris = readAnimations(main[0].data, game.palette).jumping[0];
        assert.deepEqual(Array.from(debris.rgba.subarray(40, 44)), [125, 125, 0, 255]);

        for (const object of game.objects) {
            const graphic = object.graphic;
            const planeSize = (graphic.width * graphic.height) / 8;
            const bytes = base.sections[1].data;
            for (let frame = 0; frame < graphic.frameCount; frame++) {
                const start = graphic.offset + frame * graphic.frameSize;
                const image = graphic.frames[frame];
                for (let pixel = 0; pixel < image.width * image.height; pixel++) {
                    const byte = pixel >>> 3,
                        bit = 128 >>> (pixel & 7);
                    const visible = !!(bytes[start + graphic.maskOffset + byte] & bit);
                    assert.equal(image.rgba[pixel * 4 + 3], visible ? 255 : 0);
                    if (!visible) continue;
                    let color = 0;
                    for (let plane = 0; plane < 4; plane++)
                        if (bytes[start + plane * planeSize + byte] & bit) color |= 1 << plane;
                    assert.deepEqual(
                        Array.from(image.rgba.subarray(pixel * 4, pixel * 4 + 3)),
                        palette[color],
                        `Level ${index}, object ${object.id}, frame ${frame}`,
                    );
                }
            }
        }
        const landscape = readSpecial(specialData);
        for (let strip = 0; strip < 4; strip++) {
            const image = landscape.strips[strip];
            for (let pixel = 0; pixel < image.width * image.height; pixel++) {
                const x = 320 + (pixel % image.width),
                    y = strip * 40 + Math.floor(pixel / image.width);
                assert.equal(game.terrain.has(x, y), !!image.rgba[pixel * 4 + 3]);
                if (game.terrain.has(x, y))
                    assert.deepEqual(
                        game.palette[game.terrain.get(x, y)],
                        Array.from(image.rgba.subarray(pixel * 4, pixel * 4 + 3)),
                    );
            }
        }
    }
    assert.equal(JSON.stringify(base.metadata.palette), before);
    const ordinary = await createGame(0);
    assert.equal(ordinary.graphics, base);
    assert.deepEqual(ordinary.palette, base.metadata.palette);
});

test("VGA fades clamp individual DAC components instead of multiplying opacity", () => {
    const surface = new Surface(1, 1);
    const fade = new PaletteFade();
    fade.start("out", 60);
    assert.equal(fade.advance(0), false);
    assert.equal(fade.advance(5000 / 70), false);
    surface.pixel(0, 0, rgb([60, 32, 8]));
    fade.apply(surface);
    assert.deepEqual(Array.from(surface.rgba), [...rgb([50, 22, 0]), 255]);
    assert.equal(fade.advance(30000 / 70), true);
    surface.pixel(0, 0, rgb([60, 32, 8]));
    fade.apply(surface);
    assert.deepEqual(Array.from(surface.rgba), [0, 0, 0, 255]);

    fade.start("in", 60);
    fade.advance(0);
    fade.advance(5000 / 70);
    surface.pixel(0, 0, rgb([60, 32, 8]));
    fade.apply(surface);
    assert.deepEqual(Array.from(surface.rgba), [...rgb([10, 10, 8]), 255]);
    fade.advance(30000 / 70);
    surface.pixel(0, 0, rgb([60, 32, 8]));
    fade.apply(surface);
    assert.deepEqual(Array.from(surface.rgba), [...rgb([60, 32, 8]), 255]);
});

test("palette transitions keep their speed across refresh rates and freeze while hidden", () => {
    for (const refresh of [30, 60, 120, 144]) {
        const fade = new PaletteFade();
        fade.start("in", 60);
        fade.advance(0);
        for (let frame = 1; frame <= refresh; frame++) fade.advance((frame * 1000) / refresh);
        assert.equal(fade.steps, 70);
    }
    const fade = new PaletteFade();
    fade.start("in", 60);
    fade.advance(0);
    fade.advance(100);
    assert.equal(fade.steps, 7);
    fade.resetClock();
    fade.advance(10000);
    assert.equal(fade.steps, 7);
    fade.advance(10100);
    assert.equal(fade.steps, 14);
});
