import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesCollisionMap } from "../src/engines/chronicles/collision.mjs";
import { readStyleObjects } from "../src/engines/chronicles/assets/styles.mjs";
import {
    canPaintLandscapeRegion,
    ChroniclesLandscape,
    LandscapeLayer,
} from "../src/engines/chronicles/graphics/landscape.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-landscape.json", import.meta.url)),
);

test("landscape overlap matches the 222 original DOS layer decisions", () => {
    for (const { fields, layers } of reference.cases)
        layers.forEach((value, layer) =>
            assert.equal(
                Number(canPaintLandscapeRegion(fields, layer)),
                value,
                `${fields}:${layer}`,
            ),
        );
});

test("dense zero blocks are transparent; explicit sparse block zero paints black", () => {
    const object = Uint8Array.of(1, 0, 0x20, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0);
    const dense = Uint8Array.of(2, 0, 1, 1, 0, 0, 0);
    const sparse = Uint8Array.of(2, 0, 0, 1, 0, 7, 0, 0, 0, 0, 0);
    const block = new Uint8Array(16);
    const collision = new ChroniclesCollisionMap(8, 2);
    const landscape = new ChroniclesLandscape(8, 2, collision);
    landscape.pixels.fill(7);
    landscape.draw(readStyleObjects(object, dense, block).frame(1), 0, 0);
    assert.ok(landscape.pixels.every((value) => value === 7));
    landscape.draw(readStyleObjects(object, sparse, block).frame(1), 0, 0);
    assert.ok(landscape.pixels.every((value) => value === 0));
});

test("terrain and pickups mask whole blocks independently of palette indices", () => {
    const collision = new ChroniclesCollisionMap(24, 4);
    const landscape = new ChroniclesLandscape(24, 4, collision);
    const image = {
        width: 24,
        height: 4,
        pixels: new Uint8Array(96).fill(5),
        mask: new Uint8Array(96).fill(1),
    };
    collision.cells[1] = 0x00200000;
    collision.cells[3] = 0x80000000;
    landscape.draw(image, 0, 0, LandscapeLayer.OBJECT);
    assert.equal(landscape.pixels[0], 5);
    assert.equal(landscape.pixels[8], 0);
    assert.equal(landscape.pixels[2 * 24], 0);
    assert.equal(landscape.pixels[3 * 24 + 8], 5);
    landscape.draw(image, -8, 0, LandscapeLayer.DESTRUCTIBLE);
    assert.equal(landscape.pixels[8], 5);
    assert.equal(landscape.pixels[2 * 24], 5);
});
