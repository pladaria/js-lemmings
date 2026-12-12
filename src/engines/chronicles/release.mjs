import { ChroniclesLemming } from "./lemming.mjs";
import { LemmingPose as Pose, LemmingState as State } from "./lemming-states.mjs";

const MAX_ENTRANCES = 6;
const INITIAL_MOTION = 0x0dd0;
const word = (value) => (value << 16) >> 16;

/** Overlay 2:7969 creates a resting lemming whose first update decides its support. */
export function createReleasedLemming(id, x, y, direction, motions) {
    const lemming = new ChroniclesLemming(id, word(x + 8), word(y + 14), {
        direction,
        state: State.WALKING,
        pose: Pose.REST,
    });
    const motion = lemming.motion;
    motion.append(motions.clip(INITIAL_MOTION));
    const frame = motion.frames[motion.remaining - 1];
    motion.x = word(motion.originX + frame.dx);
    motion.y = word(motion.originY + frame.dy);
    motion.remaining = 0;
    lemming.frame = frame;
    lemming.nextPose = Pose.REST_FALL;
    lemming.fall.active = true;
    lemming.fall.counter = 1;
    return lemming;
}

/** Resident 8eda/8f17 rotate entrances before releasing, including alternating exits. */
export class ChroniclesRelease {
    constructor({ releaseRate, releaseDelay }, entrances = []) {
        this.entrances = [];
        for (const entrance of entrances) this.addEntrance(entrance);
        this.interval = (releaseRate + 1) & 65535;
        this.remaining = (releaseDelay + 1) & 65535;
        this.entranceIndex = 0;
    }

    addEntrance({ x, y, direction = 1, alternating = false }) {
        if (this.entrances.length === MAX_ENTRANCES) return false;
        this.entrances.push({ x, y, direction, alternating });
        return true;
    }

    removeEntrance(x, y) {
        const index = this.entrances.findIndex((entry) => entry.x === x && entry.y === y);
        if (index < 0) return false;
        const last = this.entrances.pop();
        if (index < this.entrances.length) this.entrances[index] = last;
        return true;
    }

    /** The world owns population limits and the original pause/transition gates. */
    step(release, { stopped = false } = {}) {
        if (stopped || !this.entrances.length) return null;
        this.remaining = (this.remaining - 1) & 65535;
        if (this.remaining) return null;
        this.remaining = this.interval;
        this.entranceIndex = (this.entranceIndex + 1) & 255;
        if (this.entranceIndex >= this.entrances.length) this.entranceIndex = 0;
        const entry = this.entrances[this.entranceIndex];
        if (entry.alternating) entry.direction = -entry.direction;
        return release(entry.x, entry.y, entry.direction);
    }
}
