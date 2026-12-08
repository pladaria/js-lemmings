import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import definition from "../src/games/lemmings-2/configuration.mjs";
import { TribesResources } from "../src/engines/tribes/assets/resources.mjs";
import { IndexedSurface } from "../src/engines/tribes/graphics/indexed-surface.mjs";
import {
    createGameplayPalette,
    TribesPaletteFade,
} from "../src/engines/tribes/graphics/palette.mjs";

test("the level loader shares immutable banks and restarting restores world data", async () => {
    const requests = new Map();
    const resources = new TribesResources(definition, {
        fetch: async (url) => {
            requests.set(url.href, (requests.get(url.href) ?? 0) + 1);
            const data = await readFile(url);
            return {
                ok: true,
                arrayBuffer: async () =>
                    data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
            };
        },
    });
    const [first, second] = await Promise.all([resources.loadLevel(0), resources.loadLevel(1)]);
    assert.equal(first.style, second.style);
    assert.equal(first.common, second.common);
    assert.notEqual(first.terrain.pixels, second.terrain.pixels);
    assert.ok([...requests.values()].every((count) => count === 1));
    const initialPixels = first.terrain.pixels.slice();
    const initialCounts = first.skillCounts.slice();
    first.terrain.pixels.fill(0);
    first.skillCounts[0]--;
    first.camera.x = 100;
    for (let tick = 0; tick < 14; tick++) first.tickCountdown();
    assert.equal(first.timeSeconds, 300);
    first.tickCountdown();
    assert.equal(first.timeSeconds, 299);
    first.restart();
    assert.equal(first.timeSeconds, 300);
    assert.equal(first.camera.x, 0);
    assert.deepEqual(first.terrain.pixels, initialPixels);
    assert.deepEqual(first.skillCounts, initialCounts);
    const surface = new IndexedSurface(320, 160);
    first.drawTerrain(surface);
    assert.ok(surface.pixels.some((pixel) => pixel !== 0));
    resources.destroy();
    resources.destroy();
    await assert.rejects(resources.loadLevel(0), { name: "AbortError" });
});

test("destroying while data loads prevents a late world from being created", async () => {
    let release;
    const pending = new Promise((resolve) => {
        release = resolve;
    });
    const resources = new TribesResources(definition, {
        fetch: async (url) => {
            const data = await readFile(url);
            await pending;
            return {
                ok: true,
                arrayBuffer: async () =>
                    data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
            };
        },
    });
    const world = resources.loadLevel(0);
    resources.destroy();
    release();
    await assert.rejects(world, { name: "AbortError" });
});

test("gameplay palette setup preserves terrain colors and installs the original UI colors", () => {
    const style = Uint8Array.from({ length: 768 }, (_, i) => i % 64);
    const palette = createGameplayPalette(style, definition.tables.gameplayColors);
    assert.deepEqual(palette.slice(0, 384), style.slice(0, 384));
    assert.deepEqual([...palette.slice(128 * 3, 130 * 3)], [0, 0, 0, 56, 48, 0]);
    assert.deepEqual(palette.slice(149 * 3, 150 * 3), style.slice(6, 9));
    assert.deepEqual(palette.slice(150 * 3, 151 * 3), style.slice(3, 6));
    const white = new Uint8Array(768).fill(63);
    const mono = createGameplayPalette(white, new Uint8Array(60).fill(63), { mono: true });
    assert.ok(mono.every((value) => value === 62));
});

test("palette fades use VGA DAC units and report the original final confirmation tick", () => {
    const fade = new TribesPaletteFade(Uint8Array.of(0, 5, 63));
    for (let frame = 0; frame < 16; frame++) assert.equal(fade.step(), true);
    assert.deepEqual([...fade.colors], [0, 5, 63]);
    assert.equal(fade.step(), false);
    fade.fadeOut();
    for (let frame = 0; frame < 16; frame++) fade.step();
    assert.deepEqual([...fade.colors], [0, 0, 0]);
    fade.flashWhite();
    for (let frame = 0; frame < 16; frame++) fade.step();
    assert.deepEqual([...fade.colors], [63, 63, 63]);
});

test("DOS CycleOutline rotates exactly palette entries 145..147 in both fade buffers", () => {
    const palette = createGameplayPalette(new Uint8Array(768), definition.tables.gameplayColors);
    const fade = new TribesPaletteFade(palette);
    fade.colors.set(palette);
    const original = palette.slice(435, 444);
    fade.cycleOutline();
    const expected = Uint8Array.from([...original.subarray(3), ...original.subarray(0, 3)]);
    assert.deepEqual(fade.colors.subarray(435, 444), expected);
    assert.deepEqual(fade.target.subarray(435, 444), expected);
    assert.deepEqual(fade.colors.subarray(0, 435), palette.subarray(0, 435));
    assert.deepEqual(fade.colors.subarray(444), palette.subarray(444));
    fade.cycleOutline();
    fade.cycleOutline();
    assert.deepEqual(fade.colors, palette);
});

test("trimmed sprite offsets are added to their animation origin", () => {
    const surface = new IndexedSurface(8, 8);
    surface.drawFrame(
        {
            x: 2,
            y: 1,
            shape: {
                width: 1,
                height: 1,
                pixels: Uint8Array.of(9),
                mask: Uint8Array.of(1),
            },
        },
        1,
        2,
    );
    assert.equal(surface.pixels[3 * 8 + 3], 9);
    assert.equal(surface.pixels.filter((pixel) => pixel !== 0).length, 1);
});

test("the viewport excludes the border and scrolls inside header limits", async () => {
    const resources = new TribesResources(definition, {
        fetch: async (url) => ({
            ok: true,
            arrayBuffer: async () => new Uint8Array(await readFile(url)).buffer,
        }),
    });
    const world = await resources.loadLevel(2);
    const surface = new IndexedSurface(320, 160);
    assert.deepEqual(world.viewportOrigin, { x: 336, y: 16 });
    world.drawTerrain(surface);
    assert.equal(surface.pixels[0], world.terrain.pixels[16 * world.terrain.width + 336]);
    world.scroll(1, -1);
    assert.deepEqual(world.viewportOrigin, { x: 336, y: 16 });
    world.scroll(-1, 0);
    assert.deepEqual(world.viewportOrigin, { x: 328, y: 16 });
    for (let step = 0; step < 100; step++) world.scroll(-1, 0);
    assert.deepEqual(world.viewportOrigin, { x: 16, y: 16 });
    world.level.camera.x = 323;
    world.restart();
    assert.deepEqual(world.viewportOrigin, { x: 336, y: 16 });
    resources.destroy();
});

test("frontend target overshoot is preserved until the six-bit VGA DAC projection", () => {
    const surface = new IndexedSurface(1, 1);
    const rgba = surface.rgba(Uint8Array.of(95, 255, 64));
    assert.deepEqual([...rgba], [125, 255, 0, 255]);
});
