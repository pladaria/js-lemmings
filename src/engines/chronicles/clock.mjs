export const LEVEL_TIME_SECONDS = 7 * 60;
const UPDATES_PER_SECOND = 20;
const SECONDS_PER_MINUTE = 60;
const WARNING_MINUTE = 6;

export const ClockSound = Object.freeze({ WARNING: 34, EXPIRED: 27 });

/** Resident 8bae/8bd9/8b5d. The displayed clock measures elapsed time toward seven minutes. */
export class ChroniclesClock {
    constructor(remainingSeconds = LEVEL_TIME_SECONDS) {
        if (
            !Number.isInteger(remainingSeconds) ||
            remainingSeconds < 0 ||
            remainingSeconds > LEVEL_TIME_SECONDS
        )
            throw new RangeError("Invalid Chronicles time remaining");
        this.elapsed = LEVEL_TIME_SECONDS - remainingSeconds;
        this.updatesRemaining = UPDATES_PER_SECOND;
        this.expired = false;
    }

    get remainingSeconds() {
        return LEVEL_TIME_SECONDS - this.elapsed;
    }

    /** One logical world update. The caller supplies the original end-of-level eligibility. */
    step({ paused = false, learner = false, allowTimeout = true } = {}) {
        const events = { stopMusic: false, sound: null };
        if (paused || this.expired || --this.updatesRemaining !== 0) return events;
        this.updatesRemaining = UPDATES_PER_SECOND;
        this.elapsed++;
        const minute = Math.floor(this.elapsed / SECONDS_PER_MINUTE);
        const second = this.elapsed % SECONDS_PER_MINUTE;
        if (!learner) {
            if (minute === WARNING_MINUTE && second === 54) events.stopMusic = true;
            else if (minute === WARNING_MINUTE && second >= 55) events.sound = ClockSound.WARNING;
            else if (this.elapsed === LEVEL_TIME_SECONDS) events.sound = ClockSound.EXPIRED;
        }
        if (this.elapsed === LEVEL_TIME_SECONDS) {
            this.expired = allowTimeout && !learner;
            if (!this.expired) this.elapsed = 0;
        }
        return events;
    }

    /** A clock pickup removes one elapsed minute, stopping at zero; it preserves the subsecond. */
    rewindMinute() {
        this.elapsed = Math.max(0, this.elapsed - SECONDS_PER_MINUTE);
    }
}
