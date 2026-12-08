import { IndexedSurface } from "../graphics/indexed-surface.mjs";

/** Native frontend presentation primitives. No original script instructions are executed. */
export class TribesScene {
    constructor(art, text, { palette = art.palettes[0], colors = 256, fadeDelay = 0 } = {}) {
        this.art = art;
        this.text = text;
        this.surface = new IndexedSurface();
        this.palette = Uint8Array.from(palette);
        this.targetPalette = Uint8Array.from(art.palettes[1]);
        this.fadeColors = colors;
        this.fadeDelay = fadeDelay;
        this.age = 0;
        this.pending = null;
        this.pointerAnimations = [0, 1, 2];
    }

    step(input = {}) {
        this.age++;
        if (this.age >= this.fadeDelay)
            for (let index = 0; index < this.fadeColors * 3; index++) {
                const difference = this.targetPalette[index] - this.palette[index];
                this.palette[index] += Math.sign(difference) * Math.min(2, Math.abs(difference));
            }
        if (this.pending) {
            if (--this.pending.delay <= 0) {
                const { action } = this.pending;
                this.pending = null;
                return action;
            }
        } else return this.handleInput(input);
        return null;
    }

    handleInput() {
        return null;
    }

    accept(action, delay = 5) {
        this.audio?.playEffect(52);
        this.pending = { action, delay };
    }

    background() {
        this.surface.draw(this.art.background, 0, 0);
    }

    sprite(animation, x, y, frame = 0, { colorOffset = 0 } = {}) {
        const frames = this.art.sprites.animations[animation];
        if (!frames?.[frame]) throw new RangeError(`Unknown frontend sprite ${animation}:${frame}`);
        this.surface.drawFrame(frames[frame], x, y, { colorOffset });
    }

    write(index, x, y, options) {
        this.text.draw(this.surface, this.art.texts[index], x, y, options);
    }

    box(index, x, y, width, options = { align: "center" }) {
        return this.text.drawBox(this.surface, this.art.texts[index], x, y, width, options);
    }

    cursor(input, { yOffset = -1 } = {}) {
        if (!input.pointer) return;
        // GAL menu cursors have a hotspot sixteen pixels from their left edge.
        const animation = this.pointerAnimations[this.pending ? 2 : input.leftHeld ? 1 : 0];
        this.sprite(animation, input.pointer.x - 16, input.pointer.y + yOffset);
    }

    draw(input = {}) {
        this.background();
        this.cursor(input);
        return this.surface;
    }
}

export function within(point, left, top, right, bottom) {
    return point && point.x >= left && point.x <= right && point.y >= top && point.y <= bottom;
}
