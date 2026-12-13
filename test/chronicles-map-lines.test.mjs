import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { drawFrontendLine } from "../src/engines/chronicles/graphics/frontend-line.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-map-lines.json", import.meta.url)),
);

test("tribe paths match original VGA rasterization, midpoint ties and clipped endpoints", () => {
    for (const entry of reference.cases) {
        const target = { width: 320, height: 240, pixels: new Uint8Array(320 * 240) };
        drawFrontendLine(target, entry.line, 243);
        const label = JSON.stringify(entry.line);
        assert.equal(target.pixels.filter(Boolean).length, entry.count, label);
        assert.equal(createHash("sha256").update(target.pixels).digest("hex"), entry.digest, label);
    }
});
