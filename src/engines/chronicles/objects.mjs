export const ObjectKind = Object.freeze({
    DESTRUCTIBLE: "destructible",
    OBJECT: "object",
    PICKUP: "pickup",
    CREATURE: "creature",
    TERRAIN: "terrain",
});

export const ObjectFlags = Object.freeze({
    CREATURE: 0x0400,
    TRIGGERED_ANIMATION: 0x4000,
    PICKUP: 0x8000,
});

/** Overlay 2:2bee classifies permanent instances from their own OBJ flags. */
export function objectKind(flags, permanent) {
    if (!permanent) return ObjectKind.DESTRUCTIBLE;
    if (flags & ObjectFlags.PICKUP) return ObjectKind.PICKUP;
    if (flags & ObjectFlags.CREATURE && (flags & 255) >= 208) return ObjectKind.CREATURE;
    if (!(flags & 0x22fe) || flags & 0xc400) return ObjectKind.OBJECT;
    return ObjectKind.TERRAIN;
}

/** An original style object, with its independent frame delay, loop pause and trigger state. */
export class ChroniclesObject {
    constructor(id, placement, definition, permanent) {
        this.id = id;
        this.definition = definition;
        this.kind = objectKind(definition.flags, permanent);
        this.x = Math.trunc(placement.x / 8) * 8;
        this.y = Math.trunc(placement.y / 2) * 2;
        this.triggered = Boolean(definition.flags & ObjectFlags.TRIGGERED_ANIMATION);
        this.baseDelay = definition.animationTiming & 127;
        this.loopPause = definition.animationTiming >>> 9;
        this.loopLimit = (definition.animationTiming >>> 7) & 3;
        this.reset();
    }

    /** Overlay 2:2b5d initializes both passive and contact-triggered animations. */
    reset() {
        this.frame = this.definition.initialFrame;
        this.delay = (this.baseDelay + this.loopPause) & 255;
        this.remainingLoops = this.triggered && this.definition.frameCount > 1 ? 1 : this.loopLimit;
        this.active = this.definition.frameCount > 1 && !this.triggered;
    }

    activate() {
        if (this.definition.frameCount <= 1 || this.active || !this.remainingLoops) return false;
        this.active = true;
        return true;
    }

    /** Resident 6286; pausing never consumes an object's animation delay. */
    advance({ paused = false, suspended = false } = {}) {
        if (!this.active || paused || suspended) return null;
        if (this.delay) {
            this.delay--;
            return null;
        }
        const previous = this.frame;
        let next = previous + 1;
        if (next >= this.definition.frameCount) next = 1;
        let completed = false;
        this.delay = this.baseDelay;
        if (next === this.definition.initialFrame) {
            if (this.remainingLoops && --this.remainingLoops === 0) {
                if (this.triggered) {
                    // Overlay 2:3b32 permits reactivation for the two reusable trigger modes.
                    if (this.loopLimit === 1 || this.loopLimit === 2) this.remainingLoops = 1;
                    else next = previous;
                } else next = previous;
                this.active = false;
                completed = true;
            }
            this.delay = (this.delay + this.loopPause) & 255;
        }
        this.frame = next;
        return {
            changed: next !== previous,
            completed,
            effectSet: this.definition.effectSet,
            effectFrame: previous,
        };
    }
}
