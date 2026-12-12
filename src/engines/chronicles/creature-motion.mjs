const MOTION_CAPACITY = 23;
const word = (value) => (value << 16) >> 16;

/** Native creature motion shares clip-boundary displacement rules with lemmings. */
export class ChroniclesCreatureMotion {
    constructor(x, y) {
        this.x = this.originX = x;
        this.y = this.originY = y;
        this.pendingX = this.pendingY = 0;
        this.width = this.height = 0;
        this.spriteBank = 0;
        this.frames = [];
        this.remaining = 0;
    }

    append(clip) {
        if (this.remaining + clip.steps.length > MOTION_CAPACITY)
            throw new RangeError("Chronicles creature motion queue exceeds its original capacity");
        this.width = clip.width;
        this.height = clip.height;
        this.spriteBank = clip.spriteBank;
        this.pendingX = word(this.pendingX + clip.dx);
        this.pendingY = word(this.pendingY + clip.dy);
        for (let i = 0; i < clip.steps.length; i++)
            this.frames[this.remaining + i] = { ...clip.steps[i] };
        this.remaining += clip.steps.length;
    }

    peek() {
        if (!this.remaining) return null;
        const frame = this.frames[this.remaining - 1];
        this.x = word(this.originX + frame.dx);
        this.y = word(this.originY + frame.dy);
        return frame;
    }

    advance() {
        const frame = this.peek();
        if (frame) this.remaining--;
        return frame;
    }

    commit() {
        if (this.remaining) throw new Error("Cannot commit unfinished Chronicles creature motion");
        this.x = word(this.x + this.pendingX);
        this.y = word(this.y + this.pendingY);
        this.originX = word(this.originX + this.pendingX);
        this.originY = word(this.originY + this.pendingY);
        this.pendingX = this.pendingY = 0;
    }
}
