import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { readFgfFont } from "../src/engines/chronicles/assets/font.mjs";
import { ChroniclesFrontendText } from "../src/engines/chronicles/graphics/frontend-text.mjs";

const bytes = await readFile(
    new URL("../assets/the-lemmings-chronicles/graphics/clasic08.fgf", import.meta.url),
);
const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-menu-font.json", import.meta.url)),
);

test("proportional menu glyphs retain the original loader's baseline and text placement", () => {
    const font = readFgfFont(bytes),
        text = new ChroniclesFrontendText(font);
    assert.equal(font.baseline, 1);
    for (const { text: message, alignX, alignY, draws } of reference.cases) {
        const layout = text.layout(message, 173, 34, { alignX, alignY });
        const actual = layout.map(({ glyph, x, bottom }) => [
            x,
            bottom,
            glyph.rowBytes,
            glyph.height,
            Array.from({ length: glyph.height }, (_, row) =>
                Array.from(
                    glyph.bytes.slice(
                        (glyph.height - row - 1) * glyph.rowBytes,
                        (glyph.height - row) * glyph.rowBytes,
                    ),
                ),
            ).flat(),
        ]);
        assert.deepEqual(actual, draws, `${alignX},${alignY}: ${message}`);
        const target = { width: 320, height: 240, pixels: new Uint8Array(76800) };
        text.draw(target, message, 173, 34, { alignX, alignY, color: 245 });
        assert.equal(
            target.pixels.some((pixel) => pixel === 245),
            true,
        );
    }
    assert.throws(() => readFgfFont(bytes.subarray(0, 100)), /Invalid/);
});
