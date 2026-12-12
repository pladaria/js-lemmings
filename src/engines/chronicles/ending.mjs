export const LevelEndReason = Object.freeze({ NONE: 0, POPULATION: 1, TIMEOUT: 2 });
export const LevelEndPhase = Object.freeze({
    PLAYING: "playing",
    WAITING: "waiting",
    FADING: "fading",
    COMPLETE: "complete",
});

/** Overlay 2:1ef0 removes one unit from the largest channel, preferring B, G, R on ties. */
export function fadeColor(colors, offset) {
    let channel = colors[offset] > colors[offset + 1] ? 0 : 1;
    if (colors[offset + 2] >= colors[offset + channel]) channel = 2;
    if (!colors[offset + channel]) return false;
    colors[offset + channel]--;
    return true;
}

/** Original 1fbf/205a copies six-bit colors and removes up to six channel units per frame. */
export class ChroniclesPaletteFade {
    constructor(palette) {
        if (palette.length !== 768) throw new RangeError("Invalid Chronicles fade palette");
        this.colors = Uint8Array.from(palette, (color) => color & 63);
        this.finished = false;
    }

    step() {
        let changed = false;
        for (let offset = 0; offset < this.colors.length; offset += 3)
            for (let pass = 0; pass < 6; pass++)
                changed = fadeColor(this.colors, offset) || changed;
        // Original 205a clears its active flag only on a frame that begins completely black.
        this.finished = !changed;
        return this.finished;
    }
}

/** Original 1c70 eligibility is independent of the frontend's eventual result screen. */
export class ChroniclesLevelEnding {
    constructor() {
        this.reason = LevelEndReason.NONE;
        this.phase = LevelEndPhase.PLAYING;
        this.delay = 0;
        this.stopMusic = false;
        this.fade = null;
    }

    check({
        population,
        nukeCountdown,
        expired,
        learner = false,
        enabled = true,
        inhibited = false,
    }) {
        if (!enabled || inhibited) return null;
        if (population.empty && (population.stopped || nukeCountdown === 1)) {
            if (this.phase === LevelEndPhase.PLAYING) {
                this.phase = LevelEndPhase.WAITING;
                this.delay = nukeCountdown === 1 ? 10 : 1;
                if (nukeCountdown !== 1) this.stopMusic = true;
            }
            if (!this.reason) this.reason = LevelEndReason.POPULATION;
            return { nukeCountdown };
        }
        if (!expired || learner || this.reason) return null;
        this.reason = LevelEndReason.TIMEOUT;
        if (population.empty) {
            this.phase = LevelEndPhase.WAITING;
            this.delay = 10;
        }
        return { nukeCountdown: 1 };
    }

    /** Gameplay's final countdown runs even while paused; palette fading starts next update. */
    step(palette) {
        if (this.phase === LevelEndPhase.WAITING) {
            this.delay = (this.delay - 1) & 65535;
            if (!this.delay) {
                this.phase = LevelEndPhase.FADING;
                this.fade = new ChroniclesPaletteFade(palette);
            }
        } else if (this.phase === LevelEndPhase.FADING && this.fade.step())
            this.phase = LevelEndPhase.COMPLETE;
        return this.phase;
    }
}
