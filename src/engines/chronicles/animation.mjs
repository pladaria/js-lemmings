const MOTION_CAPACITY = 20;
const signedWord = (value) => (value << 16) >> 16;

/** Queued animation motion; collision decisions run when a lemming reaches a clip boundary. */
export class ChroniclesMotion {
    constructor(x, y) {
        this.x = this.originX = x;
        this.y = this.originY = y;
        this.pendingX = this.pendingY = 0;
        this.height = 16;
        this.category = 0;
        this.frames = Array(MOTION_CAPACITY).fill(null);
        this.remaining = 0;
    }

    /** Overlay 2:7abf. A repeated pose keeps its existing frame sequence. */
    append(clip, { reuse = false, repeatFirst = false, count = clip.steps.length } = {}) {
        if (!Number.isInteger(count) || count < 0 || this.remaining + count > MOTION_CAPACITY)
            throw new RangeError("Chronicles lemming motion queue exceeds its original capacity");
        if (repeatFirst && !clip.steps.length)
            throw new RangeError("Cannot repeat an empty Chronicles motion");
        if (!repeatFirst && count !== clip.steps.length)
            throw new RangeError("Invalid Chronicles motion step count");
        this.category = clip.category;
        this.height = clip.height;
        this.pendingX = signedWord(this.pendingX + clip.dx);
        this.pendingY = signedWord(this.pendingY + clip.dy);
        if (!reuse || repeatFirst)
            for (let index = 0; index < count; index++)
                this.frames[this.remaining + index] = { ...clip.steps[repeatFirst ? 0 : index] };
        this.remaining += count;
    }

    /** Overlay 2:86a7. Records are stored in the reverse of their display order. */
    advance() {
        if (!this.remaining) return null;
        const frame = this.frames[this.remaining - 1];
        if (!frame) throw new Error("Missing queued Chronicles motion frame");
        this.x = signedWord(this.originX + frame.dx);
        this.y = signedWord(this.originY + frame.dy);
        this.remaining--;
        return frame;
    }

    /** Commit clip displacement before making the next collision probes. */
    commit() {
        if (this.remaining) throw new Error("Cannot commit an unfinished Chronicles motion");
        this.x = signedWord(this.x + this.pendingX);
        this.y = signedWord(this.y + this.pendingY);
        this.originX = signedWord(this.originX + this.pendingX);
        this.originY = signedWord(this.originY + this.pendingY);
        this.pendingX = this.pendingY = 0;
    }
}
