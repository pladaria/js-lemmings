import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { readPanelBank } from "../src/engines/chronicles/assets/panel.mjs";
import { drawIndexedSprite } from "../src/engines/chronicles/graphics/world.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-panel.json", import.meta.url)),
);
const banks = new Map();
for (const style of [4, 5, 10]) {
    const name = String(style).padStart(3, "0");
    const bytes = await Promise.all(
        ["din", "del"].map((extension) =>
            readFile(
                new URL(
                    `../assets/the-lemmings-chronicles/graphics/tpanl${name}.${extension}`,
                    import.meta.url,
                ),
            ),
        ),
    );
    assert.equal(
        createHash("sha256").update(bytes[0]).digest("hex"),
        reference.sources[style].indexSha256,
    );
    assert.equal(
        createHash("sha256").update(bytes[1]).digest("hex"),
        reference.sources[style].dataSha256,
    );
    banks.set(style, readPanelBank(...bytes));
}

test("2,472 panel drawings match original VGA pixels at all four horizontal alignments", () => {
    for (const scenario of reference.cases) {
        const bank = banks.get(scenario.style);
        const frame =
            scenario.format === "raw"
                ? bank.picture(scenario.id, scenario.storedWidth, scenario.height, {
                      transparent: scenario.opaque ? null : 0,
                  })
                : bank.delta(scenario.id);
        const target = {
            width: reference.width,
            height: reference.height,
            pixels: new Uint8Array(reference.width * reference.height).fill(99),
        };
        drawIndexedSprite(
            target,
            frame,
            scenario.x,
            scenario.y,
            scenario.format === "raw" ? { width: scenario.width } : {},
        );
        assert.equal(
            createHash("sha256").update(target.pixels).digest("hex"),
            scenario.pixelsSha256,
            JSON.stringify(scenario),
        );
        assert.equal(target.pixels.filter((color) => color !== 99).length, scenario.written);
    }
});
