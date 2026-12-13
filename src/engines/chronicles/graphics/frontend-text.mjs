import { drawIndexedSprite } from "./world.mjs";

/** Original proportional FGF text, independent from FONT.DEL's colored result glyphs. */
export class ChroniclesFrontendText {
    constructor(font) {
        this.font = font;
    }

    layout(text, x, y, { alignX = 0, alignY = 0 } = {}) {
        const { glyphs, firstCharacter, baseline } = this.font;
        const letters = Array.from(
            text.split("\0", 1)[0],
            (character) => glyphs[character.charCodeAt(0) - firstCharacter],
        ).filter(Boolean);
        const width = letters.reduce((sum, glyph) => sum + glyph.width, 0),
            height = Math.max(0, ...letters.map((glyph) => glyph.height));
        if (alignX >= 0) x -= Math.floor(((alignX + 1) * (width - 1)) / 2);
        let bottom = y + baseline;
        if (alignY >= 0) bottom += Math.trunc(((alignY + 1) * (height - baseline - 1)) / 2);
        return letters.map((glyph) => {
            const placed = { glyph, x, bottom };
            x += glyph.width;
            return placed;
        });
    }

    draw(target, text, x, y, { color = 1, ...options } = {}) {
        for (const { glyph, x: glyphX, bottom } of this.layout(text, x, y, options)) {
            const width = glyph.rowBytes * 8,
                height = glyph.height;
            const pixels = new Uint8Array(width * height).fill(color),
                mask = new Uint8Array(pixels.length);
            for (let row = 0; row < height; row++)
                for (let column = 0; column < width; column++)
                    mask[row * width + column] = Number(
                        Boolean(
                            glyph.bytes[row * glyph.rowBytes + (column >> 3)] &
                            (128 >> (column & 7)),
                        ),
                    );
            drawIndexedSprite(target, { width, height, pixels, mask }, glyphX, bottom - height + 1);
        }
    }
}
