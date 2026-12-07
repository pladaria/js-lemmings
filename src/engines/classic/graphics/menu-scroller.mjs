import { bitmap } from "../assets/bitmap.mjs";
import { FixedClock } from "../../../platform/clock.mjs";

const WIDTH = 560;
const HEIGHT = 16;
const CHARACTER_WIDTH = 16;
const SCROLL_STEP = 4;
const ANIMATION_HZ = 30;

/** The original credit conveyor: a moving ribbon and two synchronized crank operators. */
export class MenuScroller {
    constructor(data, palette, definition) {
        this.messages = definition.tables.scroller;
        this.fontOffset = definition.menu.fontOffset;
        const layout = definition.menu.scroller;
        this.data = data;
        this.palette = palette;
        this.clock = new FixedClock(ANIMATION_HZ);
        this.glyphs = new Map();
        // Routines 7d8d and 7e2f select these bitmaps in the menu's second resource bank.
        this.ribbon = bitmap(data, 16, 16, 4, layout.ribbonOffset, palette);
        this.cranks = layout.crankOffsets.map((offset) =>
            Array.from({ length: 16 }, (_, frame) =>
                bitmap(data, 48, 16, 4, offset + frame * 384, palette),
            ),
        );
        this.reset();
    }
    reset() {
        this.scrollPixels = 4;
        this.pauseTicks = 0;
        this.messageIndex = 0;
        this.characterIndex = 0;
        this.buffer = {
            width: WIDTH,
            height: HEIGHT,
            rgba: new Uint8ClampedArray(WIDTH * HEIGHT * 4),
        };
        for (let x = 0; x < WIDTH; x += CHARACTER_WIDTH) this.fillColumn(x);
        this.resetClock();
    }
    resetClock() {
        this.clock.reset();
    }
    fillColumn(x) {
        for (let y = 0; y < HEIGHT; y++) {
            const start = y * CHARACTER_WIDTH * 4;
            this.buffer.rgba.set(
                this.ribbon.rgba.subarray(start, start + CHARACTER_WIDTH * 4),
                (y * WIDTH + x) * 4,
            );
        }
    }
    nextCharacter() {
        let message = this.messages[this.messageIndex];
        if (this.characterIndex === message.text.length) {
            this.pauseTicks = message.pauseTicks;
            this.messageIndex = (this.messageIndex + 1) % this.messages.length;
            this.characterIndex = 0;
            message = this.messages[this.messageIndex];
        }
        return message.text[this.characterIndex++];
    }
    insertCharacter(char) {
        if (char === " ") return;
        if (!this.glyphs.has(char)) {
            const offset = this.fontOffset + (char.charCodeAt(0) - 33) * 96;
            this.glyphs.set(
                char,
                bitmap(this.data, 16, 16, 2, offset, this.palette.slice(4, 8), offset + 64),
            );
        }
        const glyph = this.glyphs.get(char);
        for (let y = 0; y < HEIGHT; y++) {
            for (let x = 0; x < CHARACTER_WIDTH; x++) {
                const source = (y * CHARACTER_WIDTH + x) * 4;
                if (!glyph.rgba[source + 3]) continue;
                const destination = (y * WIDTH + WIDTH - CHARACTER_WIDTH + x) * 4;
                this.buffer.rgba.set(glyph.rgba.subarray(source, source + 4), destination);
            }
        }
    }
    tick() {
        if (this.pauseTicks > 0) {
            this.pauseTicks--;
            return;
        }
        this.scrollPixels += SCROLL_STEP;
        if (this.scrollPixels % CHARACTER_WIDTH === 0) {
            this.fillColumn(WIDTH - CHARACTER_WIDTH);
            // The DOS stream starts a pause after inserting the next message's first character.
            this.insertCharacter(this.nextCharacter());
        }
        const rowBytes = WIDTH * 4;
        for (let y = 0; y < HEIGHT; y++) {
            const start = y * rowBytes;
            this.buffer.rgba.copyWithin(start, start + SCROLL_STEP * 4, start + rowBytes);
            // These incoming pixels stay concealed beneath the right-hand crank graphic.
            for (let x = WIDTH - SCROLL_STEP; x < WIDTH; x++) {
                const pixel = (y * WIDTH + x) * 4;
                this.buffer.rgba.set([...this.palette[0], 255], pixel);
            }
        }
    }
    advance(now) {
        this.clock.advance(now, () => this.tick());
    }
    draw(surface) {
        const frame = (this.scrollPixels / SCROLL_STEP) % 16;
        surface.draw(this.buffer, 48, 334);
        surface.draw(this.cranks[0][frame], 0, 334);
        surface.draw(this.cranks[1][frame], 592, 334);
    }
}
