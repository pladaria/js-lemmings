import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesCollisionMap } from "../src/engines/chronicles/collision.mjs";
import { chooseWaterMotion } from "../src/engines/chronicles/physics/water.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-water.json", import.meta.url)),
);

function* scenarios() {
    for (const right of reference.right)
        for (const surface of reference.surface)
            for (const tool of reference.tools)
                for (const pose of reference.poses)
                    for (const rectangles of reference.geometries)
                        yield { right, surface, tool, pose, rectangles };
    let seed = reference.random.seed;
    const pick = (items) => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return items[seed % items.length];
    };
    for (let index = 0; index < reference.random.count; index++) {
        const rectangles = [];
        for (let y = 40; y < 72; y += 2)
            for (let x = 64; x < 104; x += 8) {
                const fields = pick(reference.random.flags);
                if (fields) rectangles.push([x, y, 8, 2, fields]);
            }
        yield {
            rectangles,
            right: pick(reference.right),
            surface: pick(reference.surface),
            tool: pick(reference.tools),
            pose: pick(reference.poses),
        };
    }
}

test("water contact and shore decisions match 3,176 unchanged original DOS calls", () => {
    const digest = createHash("sha256");
    let index = 0;
    for (const input of scenarios()) {
        const collisions = new ChroniclesCollisionMap(320, 160);
        for (const [left, top, width, height, fields] of input.rectangles)
            for (let y = top / 2; y < (top + height) / 2; y++)
                for (let x = left / 8; x < (left + width) / 8; x++)
                    collisions.cells[y * collisions.width + x] = fields;
        const result = chooseWaterMotion(
            {
                origin: { x: 80, y: 64 },
                direction: input.right ? 1 : -1,
                motion: { pose: input.pose },
                water: { onSurface: input.surface },
                carriedTool: input.tool ? { kind: input.tool } : null,
            },
            collisions,
        );
        const values = [
            result.pose,
            Number(result.direction > 0),
            Number(result.onSurface),
            Number(Boolean(input.tool) && !result.discardTool),
            Number(result.clearPickupReference),
        ];
        const example = reference.examples.find((example) => example.index === index);
        if (example) assert.deepEqual(values, example.values, JSON.stringify(input));
        digest.update(Uint8Array.from(values));
        index++;
    }
    assert.equal(index, reference.count);
    assert.equal(digest.digest("hex"), reference.resultSha256);
});
