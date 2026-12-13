const MOTION_CAPACITY = 16;
const DEFAULT_EFFECT_CAPACITY = 20;
const word = (value) => (value << 16) >> 16;

/** Secondary motion offsets are incremental; they do not share the lemming origin model. */
export class ChroniclesMotionEffect {
    constructor(id, x, y, direction) {
        this.id = id;
        this.x = word(x);
        this.y = word(y);
        this.direction = direction;
        this.width = this.height = 0;
        this.frames = [];
        this.remaining = 0;
        this.spriteBank = 0;
        // Original 772b draws flag one before lemmings, and flag zero afterward.
        this.behindActors = false;
        this.removed = false;
        this.frame = null;
    }

    /** Overlay 2:8f50 can concatenate effects before any playback. */
    append(clip, { behindActors = false } = {}) {
        if (this.remaining + clip.steps.length > MOTION_CAPACITY)
            throw new RangeError("Chronicles secondary motion exceeds its original capacity");
        this.width = clip.width;
        this.height = clip.height;
        this.behindActors = behindActors;
        this.spriteBank = clip.finalFlag;
        for (let index = 0; index < clip.steps.length; index++)
            this.frames[this.remaining + index] = { ...clip.steps[index] };
        this.remaining += clip.steps.length;
        return this;
    }

    advance() {
        if (!this.remaining) {
            this.removed = true;
            return;
        }
        this.frame = this.frames[--this.remaining];
        this.x = word(this.x + this.frame.dx);
        this.y = word(this.y + this.frame.dy);
    }
}

/** Original secondary pool order is allocation order; completed clips survive their final tick. */
export class ChroniclesMotionEffects {
    constructor(capacity = DEFAULT_EFFECT_CAPACITY) {
        this.capacity = capacity;
        this.active = [];
    }

    add(x, y, clip, { direction = 0, behindActors = false } = {}) {
        if (this.active.length >= this.capacity) return null;
        let id = 1;
        while (this.active.some((effect) => effect.id === id)) id++;
        const effect = new ChroniclesMotionEffect(id, x, y, direction).append(clip, {
            behindActors,
        });
        this.active.push(effect);
        return effect;
    }

    step() {
        for (const effect of this.active) effect.advance();
        this.active = this.active.filter((effect) => !effect.removed);
    }
}
