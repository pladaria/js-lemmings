import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import {
    readCmpBank,
    readDacPalette,
    readPcx,
} from "../src/engines/chronicles/assets/graphics.mjs";
import { readStyleObjects } from "../src/engines/chronicles/assets/styles.mjs";
import { ChroniclesMovie } from "../src/engines/chronicles/assets/movie.mjs";
import { ChroniclesResources } from "../src/engines/chronicles/assets/resources.mjs";
import { campaignLevelId } from "../src/engines/chronicles/assets/levels.mjs";
import { ChroniclesScene } from "../src/engines/chronicles/scene.mjs";

const base = new URL("../assets/the-lemmings-chronicles/", import.meta.url);
const read = (name) => readFile(new URL(name, base));
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-media.json", import.meta.url)),
);

test("all original PCX screens match independent Pillow pixels and palettes", async () => {
    for (const [name, expected] of Object.entries(reference.pictures)) {
        const bytes = await read(`front/${name}`);
        const image = readPcx(bytes);
        assert.deepEqual([image.width, image.height], [expected.width, expected.height], name);
        assert.equal(hash(image.pixels), expected.pixels, name);
        assert.equal(hash(Uint8Array.from(image.palette.flat())), expected.palette, name);
        assert.throws(() => readPcx(bytes.subarray(0, 100)), /truncated/);
    }
});

test("all movies decode to their last frame, matching FFmpeg reference samples", async () => {
    for (const [name, expected] of Object.entries(reference.movies)) {
        const movie = new ChroniclesMovie(await read(`movie/${name}`));
        assert.equal(movie.frameCount, expected.frames, name);
        let frame,
            count = 0;
        while ((frame = movie.next())) {
            if (expected.pixels[movie.index])
                assert.equal(hash(frame.pixels), expected.pixels[movie.index], name);
            assert.ok(frame.palette.every((value) => value <= 63));
            count++;
        }
        assert.equal(count, expected.frames);
        assert.equal(movie.next(), null);
        movie.reset();
        assert.equal(hash(movie.next().pixels), expected.pixels[0], `${name} replay`);
    }
});

test("all original CMP banks consume their full indices and preserve frame counts", async () => {
    const expected = new Map([
        ["styles/objec001", 65],
        ["styles/objec002", 65],
        ["styles/objec003", 65],
        ["graphics/creat000", 50],
        ["graphics/creat001", 101],
        ["graphics/creat002", 174],
        ["graphics/creat003", 95],
        ["graphics/creat004", 176],
        ["graphics/tribe004", 1256],
        ["graphics/tribe005", 1256],
        ["graphics/tribe010", 1256],
    ]);
    for (const [name, frames] of expected) {
        const bank = readCmpBank(await read(`${name}.ind`), await read(`${name}.cmp`));
        assert.equal(
            bank.reduce((total, animation) => total + animation.frames.length, 0),
            frames,
        );
    }
});

test("all 97 levels assemble original objects, frames, palettes and initial scenes", async () => {
    const resources = new ChroniclesResources(
        { assetsURL: base },
        {
            fetch: async (url) => {
                const bytes = await readFile(url);
                return { ok: true, arrayBuffer: async () => bytes };
            },
        },
    );
    try {
        const names = (await readdir(new URL("levels/", base))).filter((name) =>
            /^level\d{3}\.dat$/.test(name),
        );
        assert.equal(names.length, 97);
        const campaign = new Set(Array.from({ length: 90 }, (_, index) => campaignLevelId(index)));
        assert.equal(campaign.size, 90);
        let count = 0;
        for (const name of names) {
            const id = Number(name.slice(5, 8));
            const level = await resources.loadLevel(id);
            if (campaign.has(id)) count++;
            assert.equal(level.palette.length, 768);
            const background = (96 - 32) * 3;
            assert.deepEqual(
                level.palette.subarray(0, 3),
                level.style.colors.subarray(background, background + 3),
                `${name}: empty terrain uses palette entry 96`,
            );
            assert.deepEqual(level.palette.subarray(3, 96), level.tribe.colors.subarray(3));
            assert.deepEqual(level.palette.subarray(96, 720), level.style.colors);
            assert.deepEqual(level.palette.subarray(720), level.style.interfaceColors);
            const scene = new ChroniclesScene(level);
            assert.equal(scene.objects.length, level.destructible.length + level.permanent.length);
            assert.equal(scene.landscape.pixels.length, level.width * level.height);
            for (const kind of ["destructible", "permanent"])
                for (const placement of level[kind]) {
                    const bank = level.style[kind];
                    const definition = bank.definitions.get(placement.id);
                    assert.ok(definition, `${name}: unknown ${kind} object ${placement.id}`);
                    const collision = bank.collision(placement.id);
                    assert.equal(collision.width, definition.widthCells);
                    assert.equal(collision.height, definition.heightCells);
                    for (let frame = 0; frame < definition.frameCount; frame++) {
                        const picture = bank.frame(placement.id, frame);
                        assert.equal(picture.width, definition.widthCells * 8);
                        assert.equal(picture.height, definition.heightCells * 2);
                    }
                }
        }
        assert.equal(count, 90);
        const common = await resources.loadCommon();
        assert.equal(common.fadePalettes.length, 16 * 768);
        assert.equal(common.motions.clip(0).steps.length, 4);
    } finally {
        resources.destroy();
    }
});

test("VGA DAC colors ignore the high two source bits rather than clipping to white", () => {
    assert.deepEqual(readDacPalette(Uint8Array.of(0xea, 0x3f, 0x80)), [[170, 255, 0]]);
});

test("animated object backgrounds match 4,231 original block queries", async () => {
    const reference = JSON.parse(
        await readFile(new URL("fixtures/chronicles-background-blocks.json", import.meta.url)),
    );
    const banks = new Map();
    for (const [name, hashes] of Object.entries(reference.sources)) {
        const bytes = await Promise.all(
            ["obj", "frl", "blk"].map((extension) => read(`styles/${name}.${extension}`)),
        );
        assert.equal(hash(bytes[0]), hashes.obj);
        assert.equal(hash(bytes[1]), hashes.frl);
        banks.set(name, readStyleObjects(...bytes));
    }
    for (const [bank, id, frame, column, row, expected] of reference.cases)
        assert.equal(
            banks.get(bank).backgroundBlock(id, frame, column, row),
            expected,
            `${bank}:${id} frame ${frame} cell ${column},${row}`,
        );
});
