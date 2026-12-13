import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesCollisionMap } from "../src/engines/chronicles/collision.mjs";
import { ChroniclesRegionUpdates } from "../src/engines/chronicles/region-updates.mjs";
import { ChroniclesLandscape } from "../src/engines/chronicles/graphics/landscape.mjs";
import { terrainFadePixels } from "../src/engines/chronicles/graphics/terrain-fade.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-terrain.json", import.meta.url)),
);
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const block = (id) => ({
    pixels: Uint8Array.from({ length: 16 }, (_, pixel) => (id ? id * 17 + pixel : 0)),
});

test("terrain, fades and concurrent blockers match the original DOS queue and pixels", () => {
    let updates = 0;
    for (const scenario of reference.cases) {
        const map = new ChroniclesCollisionMap(reference.width, reference.height);
        map.cells[8 * map.width + 4] = scenario.initial;
        const landscape = new ChroniclesLandscape(reference.width, reference.height, map);
        landscape.pixels.fill(9);
        let tick = 0;
        let events = [];
        const regions = new ChroniclesRegionUpdates(map, {
            unlimited: scenario.unlimited ?? false,
            backgroundBlock: (column, row, fields) => (fields & 0x80000000 ? 21 : 23) + (tick % 2),
            paintBlock(column, row, id, fade) {
                if (fade)
                    for (const pixel of terrainFadePixels(fade.fade, fade.remaining))
                        events.push([1, column, row, id, pixel]);
                else events.push([0, column, row, id]);
                landscape.replaceBlock(column, row, block(id), fade);
            },
        });
        const digest = createHash("sha256");
        const cells = Buffer.alloc(map.cells.length * 4);
        const state = Buffer.alloc(3);
        for (; tick < scenario.ticks; tick++) {
            events = [];
            for (const [when, operation, ...args] of scenario.changes) {
                if (when !== tick) continue;
                if (operation === "terrain") {
                    const [column, row, id, fade, built] = args;
                    regions.setTerrainCell(column, row, id, { fade, built });
                } else if (operation === "blocker") regions.setBlockerArea(...args);
                else if (operation === "brick") regions.addBrick(...args, [7, 8]);
                else if (operation === "clear") regions.clearTerrainColumn(...args);
                else if (operation === "contact") regions.contactSupport(...args);
                else assert.fail(`Unknown reference operation ${operation}`);
            }
            regions.step();
            map.cells.forEach((value, i) => cells.writeUInt32LE(value, i * 4));
            state.writeUInt16LE(regions.pending.length);
            state[2] = Number(regions.unlimited);
            digest.update(state);
            digest.update(cells);
            digest.update(landscape.pixels);
            digest.update(JSON.stringify(events));
            const sample = scenario.samples.find((sample) => sample.tick === tick);
            if (sample) {
                const context = `${JSON.stringify(scenario.changes)} tick ${tick}`;
                assert.equal(regions.pending.length, sample.pending, context);
                assert.equal(regions.unlimited, sample.unlimited, context);
                assert.equal(sha256(cells), sample.cellsSha256, `cells ${context}`);
                assert.equal(sha256(landscape.pixels), sample.pixelsSha256, `pixels ${context}`);
                assert.deepEqual(events, sample.events, `events ${context}`);
            }
            updates++;
        }
        assert.equal(digest.digest("hex"), scenario.framesSha256, JSON.stringify(scenario));
    }
    assert.equal(updates, reference.cases.length * 24);
});

test("terrain redraw schedules pickup support checks like the original 192 cases", async () => {
    const reference = JSON.parse(
        await readFile(new URL("fixtures/chronicles-support-redraw.json", import.meta.url)),
    );
    for (const [previous, column, row, above, beside, expected] of reference.cases) {
        const map = new ChroniclesCollisionMap(640, 320);
        if (row) map.cells[(row - 1) * map.width + column] = above;
        if (beside && row)
            map.cells[(row - 1) * map.width + ((column + 1) % map.width)] = 0x80000000;
        const regions = new ChroniclesRegionUpdates(map);
        regions.supportChanged = previous;
        regions.redrawBackground(column, row);
        assert.equal(
            regions.supportChanged,
            expected,
            JSON.stringify({ previous, column, row, above, beside }),
        );
    }
});
