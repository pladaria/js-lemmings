const MAX_RESCUED = 99;
const byte = (value) => value & 255;

/** Original level counters distinguish active, rescued and still-unreleased lemmings. */
export class ChroniclesPopulation {
    constructor(unreleased, capacity) {
        if (
            ![unreleased, capacity].every(
                (value) => Number.isInteger(value) && value >= 0 && value <= 255,
            )
        )
            throw new RangeError("Invalid Chronicles population");
        this.unreleased = unreleased;
        this.releaseLimit = capacity;
        this.active = 0;
        this.rescued = 0;
        this.released = 0;
        this.stopped = capacity === 0;
        this.empty = true;
    }

    /** Resident 8608: placed actors do not consume the population waiting at entrances. */
    release({ placed = false } = {}) {
        this.active = byte(this.active + 1);
        if (!placed && this.unreleased) this.unreleased--;
        this.released = byte(this.released + 1);
        if (this.active >= this.releaseLimit || !this.unreleased) this.stopped = true;
        this.empty = false;
    }

    /** Resident 85d9: every rescue reduces the number of lemmings still needed on this level. */
    rescue() {
        this.rescued = Math.min(MAX_RESCUED, this.rescued + 1);
        this.releaseLimit = byte(this.releaseLimit - 1);
        if (this.active >= this.releaseLimit) this.stopped = true;
    }

    /** Resident 8653 reopens an entrance slot after removal unless the nuke is active. */
    remove({ nuking = false, onEmpty = null } = {}) {
        this.active = byte(this.active - 1);
        if (!this.active) {
            this.empty = true;
            onEmpty?.();
        }
        if (this.unreleased && !nuking && this.active < this.releaseLimit) this.stopped = false;
    }

    /** Resident 8698 does not force the stop flag when assigning zero. */
    setUnreleased(count, { nuking = false } = {}) {
        if (!Number.isInteger(count) || count < 0 || count > 255)
            throw new RangeError("Invalid Chronicles unreleased population");
        this.unreleased = count;
        if (count && !nuking && this.active < this.releaseLimit) this.stopped = false;
    }

    /** Resident 86c1 counts unreleased lemmings only if at least one lemming was rescued. */
    get survivors() {
        return this.rescued ? byte(this.rescued + this.unreleased) : 0;
    }
}
