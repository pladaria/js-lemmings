import { drawIndexedSprite } from "./world.mjs";

const GLYPH_WIDTH = 8;
const GLYPH_HEIGHT = 8;
const SCREEN_COLUMNS = 40;

/** Overlay 1:0718/0792/07cc uses the small FONT glyphs and bottom-anchored coordinates. */
export class ChroniclesResultText {
    constructor(font) {
        this.font = font;
        this.glyphs = new Map();
    }

    glyph(character) {
        const code = character.charCodeAt(0);
        const index =
            code === 32
                ? 66
                : code === 33
                  ? 67
                  : code >= 48 && code <= 57
                    ? code - 18
                    : (code - 57) & 255;
        if (!this.glyphs.has(index)) {
            const bytes = this.font.frames[index];
            if (!bytes || bytes.length < GLYPH_WIDTH * GLYPH_HEIGHT)
                throw new RangeError(`Unsupported Chronicles result character: ${character}`);
            const image = {
                width: GLYPH_WIDTH,
                height: GLYPH_HEIGHT,
                pixels: new Uint8Array(GLYPH_WIDTH * GLYPH_HEIGHT),
                mask: new Uint8Array(GLYPH_WIDTH * GLYPH_HEIGHT),
            };
            // The original caller asks for eight rows/columns, including for a larger font record.
            for (let y = 0; y < GLYPH_HEIGHT; y++)
                for (let x = 0; x < GLYPH_WIDTH; x++) {
                    const color = bytes[(GLYPH_HEIGHT - 1 - y) * GLYPH_WIDTH + x];
                    const offset = y * GLYPH_WIDTH + x;
                    image.pixels[offset] = color;
                    image.mask[offset] = Number(color !== 0);
                }
            this.glyphs.set(index, image);
        }
        return this.glyphs.get(index);
    }

    draw(target, text, x, bottom) {
        text = text.split("\0", 1)[0];
        for (const character of text) {
            drawIndexedSprite(target, this.glyph(character), x, bottom - GLYPH_HEIGHT + 1);
            x += GLYPH_WIDTH;
        }
    }

    centered(target, text, bottom) {
        text = text.split("\0", 1)[0];
        const x = (SCREEN_COLUMNS - text.length) * (GLYPH_WIDTH / 2);
        this.draw(target, text, x, bottom);
    }

    regionCentered(target, text, width, bottom) {
        text = text.split("\0", 1)[0];
        this.draw(target, text, Math.floor((width - text.length * GLYPH_WIDTH) / 2), bottom);
    }
}
