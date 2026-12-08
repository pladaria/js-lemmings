import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";

import tables from "../src/games/lemmings-2/tables.generated.mjs";
import { decodeResource } from "../src/engines/tribes/assets/compression.mjs";
import { readForm } from "../src/engines/tribes/assets/iff.mjs";
import {
    decodePlanarPixels,
    decodeSpriteShape,
    readLemmingAnimations,
    readSpriteBank,
    readFrontendPalettes,
    readFrontendTexts,
} from "../src/engines/tribes/assets/graphics.mjs";
import { readTribesLevel } from "../src/engines/tribes/assets/level.mjs";
import { readTribesStyle } from "../src/engines/tribes/assets/style.mjs";
import { TribesTerrain } from "../src/engines/tribes/terrain.mjs";
import { createTribesObjects } from "../src/engines/tribes/objects.mjs";
import { ArkAnimation } from "../src/engines/tribes/assets/animation.mjs";
import { BinaryReader } from "../src/engines/tribes/assets/binary.mjs";
import {
    readTribesInterface,
    readInterfaceSprites,
} from "../src/engines/tribes/assets/interface.mjs";

const assets = new URL("../assets/lemmings-2/", import.meta.url);
const read = async (name) => new Uint8Array(await readFile(new URL(name, assets)));

test("original interface artwork keeps all icons, counters, cursors and both fonts", async () => {
    const names = ["panel", "icons", "pointer", "font"];
    const files = await Promise.all(
        names.map(async (name) => decodeResource(await read(`${name}.dat`))),
    );
    const ui = readTribesInterface(Object.fromEntries(names.map((name, i) => [name, files[i]])));
    assert.equal(ui.icons.length, 54);
    assert.equal(ui.counters.length, 26);
    assert.equal(ui.pointers.length, 18);
    assert.equal(ui.smallFont.length, 59);
    assert.equal(ui.font.length, 102);
    assert.ok(ui.icons.slice(0, 51).every((frame) => frame.shape.height === 24));
    const black = readInterfaceSprites(
        Uint8Array.of(2, 0, 0, 0, 0, 0, 14, 0, 17, 0, 17, 0, 17, 0, 0x10, 0, 255, 255),
    )[0].shape;
    assert.equal(black.pixels[0], 0);
    assert.equal(black.mask[0], 1);
    assert.throws(() => readInterfaceSprites(Uint8Array.of(3, 0)), /index/);
});

test("resource readers reject invalid starting offsets", () => {
    for (const [start, end] of [
        [-1, 1],
        [2, 1],
        [0, 3],
        [0.5, 1],
    ])
        assert.throws(() => new BinaryReader(Uint8Array.of(1, 2), start, end), /bounds/);
});

test("the original Ark ending decodes all 100 complete VGA frames", async () => {
    const animation = new ArkAnimation(await read("ark.anm"));
    const first = animation.next();
    assert.equal(first.pixels.length, 64000);
    let last = first;
    for (let frame = 1; frame < 100; frame++) last = animation.next();
    assert.equal(animation.next(), null);
    assert.equal(animation.input.position, animation.input.end);
    assert.notDeepEqual(first.pixels, last.pixels);
});

test("GSCM expansion respects nested dictionary order and rejects corrupt streams", () => {
    const raw = Uint8Array.from([
        71, 83, 67, 77, 5, 0, 0, 0, 0, 2, 0, 200, 201, 65, 200, 66, 67, 3, 0, 201, 200, 68,
    ]);
    // Entry 200 = AB; entry 201 = (200)C. The literal D is deliberately an overflow.
    assert.throws(() => decodeResource(raw), /exceeds/);
    raw[4] = 6;
    assert.equal(new TextDecoder().decode(decodeResource(raw)), "ABCABD");
    assert.throws(() => decodeResource(raw.subarray(0, raw.length - 1)), /Truncated/);
    assert.deepEqual(decodeResource(Uint8Array.of(1, 2, 3)), Uint8Array.of(1, 2, 3));
});

test("planar VGA order and opaque black sprite pixels remain distinct from transparency", () => {
    const bitmap = decodePlanarPixels(Uint8Array.of(1, 5, 2, 6, 3, 7, 4, 8), 4, 2);
    assert.deepEqual([...bitmap.pixels], [1, 2, 3, 4, 5, 6, 7, 8]);
    const shape = decodeSpriteShape(
        Uint8Array.of(1, 0, 1, 0, 12, 0, 15, 0, 15, 0, 15, 0, 0x10, 0, 0xff, 0xff),
    );
    assert.equal(shape.pixels[0], 0);
    assert.equal(shape.mask[0], 1);
    assert.throws(() => decodePlanarPixels(Uint8Array.of(1), 4, 2), /dimensions/);
});

test("every original VGA sprite bank and lemming animation decodes", async () => {
    let banks = 0;
    let lemmingAnimations = 0;
    for (const entry of await readdir(assets, { recursive: true, withFileTypes: true })) {
        if (!entry.isFile() || !/\.(dat|iff)$/.test(entry.name)) continue;
        const path = `${entry.parentPath ?? entry.path}/${entry.name}`;
        const bytes = decodeResource(new Uint8Array(await readFile(path)));
        if (String.fromCharCode(...bytes.subarray(0, 4)) !== "FORM") continue;
        const form = readForm(bytes);
        if (form.chunks.some((chunk) => chunk.id === "L2SS")) {
            const frontend = /frontend|introdat|vstyle/.test(path);
            const bank = readSpriteBank(form, { frontend });
            assert.ok(bank.animations.length > 0);
            assert.ok(bank.animations.every((animation) => animation.length > 0));
            banks++;
        }
        if (form.type === "L2VL") lemmingAnimations += readLemmingAnimations(form).size;
        if (form.chunks.some((chunk) => chunk.id === "L2PD")) {
            assert.ok(readFrontendPalettes(form).length > 0);
            assert.ok(readFrontendTexts(form).length > 0);
        }
    }
    assert.equal(banks, 32);
    assert.equal(lemmingAnimations, 122);
});

test("all twelve styles and 124 campaign/practice files load their own VGA terrain", async () => {
    const styles = await Promise.all(
        tables.tribes.map(async (tribe) =>
            readTribesStyle(readForm(await read(tribe.style)), tables.defaultPalette),
        ),
    );
    assert.equal(styles.length, 12);
    assert.equal(
        styles.reduce((count, style) => count + style.blocks.length, 0),
        7640,
    );
    let levels = 0;
    for (const name of (await readdir(new URL("levels/", assets))).sort()) {
        const level = readTribesLevel(readForm(await read(`levels/${name}`)), tables.mapSizes);
        const style = styles[level.style];
        const terrain = new TribesTerrain(level, style);
        const { objects, collisionObjects } = createTribesObjects(level, style, terrain);
        assert.equal(objects.length, level.objects.length);
        assert.ok(collisionObjects.every((entry) => objects.includes(entry.object)));
        assert.equal(terrain.pixels.length, level.dimensions.width * level.dimensions.height);
        assert.ok(level.name.length > 0);
        for (const placement of level.objects)
            assert.ok(style.objects[placement.type], `${name}: missing object ${placement.type}`);
        if (name === "level000.dat") {
            assert.equal(level.name, "Do You Remember?");
            assert.deepEqual(level.skills, [18, 22, 24, 51, 19, 20, 21, 17]);
            assert.equal(level.timeSeconds, 300);
            assert.equal(style.objects[level.objects[0].type].type, 2);
        }
        levels++;
    }
    assert.equal(levels, 124);
});
