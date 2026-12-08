import assert from "node:assert/strict";
import { test } from "node:test";
import { TribesTerrain } from "../src/engines/tribes/terrain.mjs";

function terrainFixture() {
    const level = {
        dimensions: { width: 48, height: 8 },
        cells: [
            { flags: 0, block: 1, attributes: 0 },
            { flags: 0x1000, block: 1, attributes: 0 },
            { flags: 0x4000, block: 1, attributes: 0 },
        ],
    };
    const pixels = new Uint8Array(128).fill(5);
    pixels[0] = 0;
    return new TribesTerrain(level, { blocks: [null, { width: 16, height: 8, pixels }] });
}

const frame = {
    x: 0,
    y: 0,
    shape: { width: 2, height: 1, pixels: Uint8Array.of(0, 9), mask: Uint8Array.of(1, 0) },
};

test("construction makes opaque black solid and leaves transparent pixels intact", () => {
    const terrain = terrainFixture();
    terrain.editFrame(frame, 0, 0);
    assert.equal(terrain.pixels[0], 0);
    assert.equal(terrain.has(0, 0), true);
    assert.equal(terrain.pixels[1], 5);
    terrain.editFrame(frame, 0, 0, { erase: true });
    assert.equal(terrain.has(0, 0), false);
    assert.equal(terrain.pixels[1], 5);
});

test("destruction protects steel and restores collision for the complete touched cell", () => {
    const terrain = terrainFixture();
    assert.equal(terrain.has(16, 0), false);
    terrain.editFrame(frame, 17, 0, { erase: true });
    assert.equal(terrain.pixels[17], 5);
    for (let y = 0; y < 8; y++) for (let x = 16; x < 32; x++) assert.equal(terrain.has(x, y), true);
    assert.equal(terrain.has(0, 0), false);
});

test("scenery remains visible and non-solid after constructed terrain is removed", () => {
    const terrain = terrainFixture();
    terrain.editFrame(frame, 33, 0);
    assert.equal(terrain.pixels[33], 0);
    assert.equal(terrain.has(33, 0), true);
    terrain.editFrame(frame, 33, 0, { erase: true });
    assert.equal(terrain.pixels[33], 5);
    assert.equal(terrain.has(33, 0), false);
    assert.equal(terrain.pixels[34], 5);
    assert.equal(terrain.has(34, 0), false);
});

test("map-cell writes discard pixel remainders and mask edits clip at map edges", () => {
    const terrain = terrainFixture();
    terrain.writeBlock(1, 1, { pixels: new Uint8Array(128).fill(7) }, true);
    assert.equal(terrain.pixels[0], 7);
    assert.equal(terrain.pixels[15], 7);
    assert.equal(terrain.pixels[16], 0);
    terrain.editFrame({ ...frame, x: -1 }, 0, 0, { erase: true });
    assert.equal(terrain.pixels[0], 7);
});
