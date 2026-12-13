import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { readDelBank } from "../src/engines/chronicles/assets/graphics.mjs";
import { ChroniclesResultText } from "../src/engines/chronicles/graphics/result-text.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-result-font.json", import.meta.url)),
);
const font = readDelBank(
    ...(await Promise.all(
        ["din", "del"].map((extension) =>
            readFile(
                new URL(
                    `../assets/the-lemmings-chronicles/graphics/font.${extension}`,
                    import.meta.url,
                ),
            ),
        ),
    )),
);

test("result glyphs preserve original pixels, bottom anchoring and edge clipping", () => {
    const text = new ChroniclesResultText(font);
    for (const [[character, x, bottom], expected] of reference.cases) {
        const frame = { width: 320, height: 200, pixels: new Uint8Array(64000).fill(73) };
        text.draw(frame, character, x, bottom);
        assert.equal(
            createHash("sha256").update(frame.pixels).digest("hex"),
            expected,
            JSON.stringify([character, x, bottom]),
        );
    }
});
