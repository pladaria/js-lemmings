import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesResources } from "../src/engines/chronicles/assets/resources.mjs";
import { ChroniclesScene } from "../src/engines/chronicles/scene.mjs";
import { CollisionField } from "../src/engines/chronicles/collision.mjs";

const base = new URL("../assets/the-lemmings-chronicles/", import.meta.url);
const resources = () =>
    new ChroniclesResources(
        { assetsURL: base },
        {
            fetch: async (url) => ({ ok: true, arrayBuffer: async () => readFile(url) }),
        },
    );
const pixelsAt = (landscape, column, row) =>
    Uint8Array.from(
        { length: 16 },
        (_, pixel) =>
            landscape.pixels[
                (row * 2 + Math.floor(pixel / 8)) * landscape.width + column * 8 + (pixel % 8)
            ],
    );

test("excavation exposes each style's original object and pickup blocks", async () => {
    const data = resources();
    try {
        for (const id of [2, 102, 202]) {
            const scene = new ChroniclesScene(await data.loadLevel(id));
            assert.ok(scene.interactiveObjects.has(1), "object zero is reserved");
            for (const [reference, object] of scene.interactiveObjects) {
                assert.ok(reference > 0);
                assert.equal(scene.interactiveObjects.get(reference), object);
            }
            const { collisions, landscape, regionUpdates } = scene;
            const target = collisions.cells.findIndex(
                (fields) =>
                    fields & CollisionField.OBJECT_REFERENCE && !(fields & CollisionField.PICKUP),
            );
            assert.ok(target >= 0, `level ${id} has an object collision reference`);
            const column = target % collisions.width;
            const row = Math.floor(target / collisions.width);
            const reference = (collisions.cells[target] & CollisionField.OBJECT_REFERENCE) >>> 8;
            const object = scene.interactiveObjects.get(reference);
            assert.ok(object);
            const blockId = object.bank.backgroundBlock(
                object.definition.id,
                object.frame,
                column - object.x / 8,
                row - object.y / 2,
            );
            const expected = object.bank.block(blockId).pixels;
            collisions.cells[target] |= CollisionField.SOLID;
            landscape.replaceBlock(column, row, { pixels: new Uint8Array(16).fill(203) });
            regionUpdates.clearTerrainColumn(column * 8, row * 2, 1);
            assert.deepEqual(pixelsAt(landscape, column, row), expected, `level ${id} object`);

            const pickup = scene.pickups.find((object) => {
                const fields = collisions.at(object.x, object.y);
                return fields & CollisionField.PICKUP;
            });
            assert.ok(pickup);
            const pickupColumn = pickup.x / 8;
            const pickupRow = pickup.y / 2;
            const cell = pickupRow * collisions.width + pickupColumn;
            collisions.cells[cell] |= CollisionField.SOLID;
            landscape.replaceBlock(pickupColumn, pickupRow, {
                pixels: new Uint8Array(16).fill(203),
            });
            regionUpdates.clearTerrainColumn(pickup.x, pickup.y, 1);
            const bank = scene.level.style.permanent;
            const pickupBlock = bank.backgroundBlock(pickup.definition.id, 0, 0, 0);
            assert.deepEqual(
                pixelsAt(landscape, pickupColumn, pickupRow),
                bank.block(pickupBlock).pixels,
                `level ${id} pickup`,
            );
            const actor = { carriedTool: null };
            assert.ok(scene.inventory.take(actor, pickup.tool));
            scene.redrawPickups();
            assert.equal(collisions.cells[cell] & CollisionField.PICKUP, 0);
            const background = scene.backgroundBlock(pickupColumn, pickupRow);
            assert.deepEqual(
                pixelsAt(landscape, pickupColumn, pickupRow),
                background ? background.pixels : new Uint8Array(16),
                `level ${id} collection`,
            );
        }
    } finally {
        data.destroy();
    }
});

test("world markers retain cell offsets and distinguish placed actors", async () => {
    const data = resources();
    try {
        const first = new ChroniclesScene(await data.loadLevel(1));
        assert.deepEqual(
            first.entrances.map(({ x, y, direction, alternating }) => [
                x,
                y,
                direction,
                alternating,
            ]),
            [[40, 18, 1, true]],
        );
        assert.equal(first.creatureSpawns.length, 0);
        assert.equal(first.placedLemmings.length, 0);
        const second = new ChroniclesScene(await data.loadLevel(2));
        assert.deepEqual(
            second.entrances.map(({ x, y }) => [x, y]),
            [[216, 14]],
        );
        assert.deepEqual(
            second.placedLemmings.map(({ x, y, direction }) => [x, y, direction]),
            [
                [24, 104, -1],
                [64, 104, 1],
            ],
        );
        assert.equal(second.creatureSpawns.length, 0);
        const last = new ChroniclesScene(await data.loadLevel(229));
        assert.equal(last.placedLemmings.length, 2);
        assert.equal(last.creatureSpawns.length, last.level.enemyCount);
    } finally {
        data.destroy();
    }
});

test("construction uses tribe AUX bricks and their original palette indices", async () => {
    const data = resources();
    try {
        for (const [id, colors] of [
            [4, [17, 15, 21]],
            [5, [17, 15, 21]],
            [10, [19, 26, 20]],
        ]) {
            const tribe = await data.loadTribe(id);
            const [light, middle, dark] = colors;
            assert.deepEqual(Array.from(tribe.brickBlocks[0].pixels), [
                light,
                light,
                light,
                light,
                light,
                light,
                light,
                middle,
                light,
                middle,
                middle,
                middle,
                middle,
                middle,
                middle,
                dark,
            ]);
            assert.equal(tribe.colorRemap.length, 32);
        }
    } finally {
        data.destroy();
    }
});
