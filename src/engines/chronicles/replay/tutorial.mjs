import { ChroniclesFrontendText } from "../graphics/frontend-text.mjs";

const MESSAGE_UPDATES = 46;
const BACKGROUND_COLOR = 240;
const FOREGROUND_COLOR = 241;
const VIEWPORT_WIDTH = 320;

/** Original replay TXT files use one CRLF-terminated message per tutorial event. */
export function readChroniclesTutorial(bytes) {
    const text = new TextDecoder("ascii").decode(bytes);
    if (!text) return [];
    if (!text.endsWith("\r\n") || /[\r\n]/.test(text.replaceAll("\r\n", "")))
        throw new RangeError("Invalid Chronicles tutorial text");
    return text.slice(0, -2).split("\r\n");
}

/** Resident 9362/940b show each instruction for 46 unpaused presentation updates. */
export class ChroniclesTutorial {
    constructor(messages, font) {
        this.messages = [...messages];
        this.text = new ChroniclesFrontendText(font);
        this.reset();
    }

    reset() {
        this.index = 0;
        this.remaining = 0;
        this.message = this.visible = null;
    }

    next() {
        if (this.index === this.messages.length) return false;
        this.message = this.messages[this.index++];
        this.remaining = MESSAGE_UPDATES;
        return true;
    }

    /** Latch the image before decrementing, so repainting never shortens a message's duration. */
    step({ paused = false, suspended = false } = {}) {
        this.visible = this.remaining ? this.message : null;
        if (this.remaining && !paused && !suspended) this.remaining--;
    }

    render(target) {
        if (this.visible === null) return;
        const layout = this.text.layout(this.visible, 0, 0, { alignX: -1, alignY: 1 });
        const width = layout.reduce((sum, { glyph }) => sum + glyph.width, 0),
            x = Math.trunc((VIEWPORT_WIDTH - width) / 2);
        const put = (column, row, color) => {
            if (column >= 0 && row >= 0 && column < target.width && row < target.height)
                target.pixels[row * target.width + column] = color;
        };
        for (let row = 2; row <= 12; row++)
            for (let column = x - 2; column <= x + width + 1; column++)
                put(column, row, BACKGROUND_COLOR);
        for (let column = x - 3; column <= x + width + 2; column++) {
            put(column, 1, FOREGROUND_COLOR);
            put(column, 13, FOREGROUND_COLOR);
        }
        for (let row = 1; row <= 13; row++) {
            put(x - 3, row, FOREGROUND_COLOR);
            put(x + width + 2, row, FOREGROUND_COLOR);
        }
        this.text.draw(target, this.visible, x, 3, {
            alignX: -1,
            alignY: 1,
            color: FOREGROUND_COLOR,
        });
    }
}
