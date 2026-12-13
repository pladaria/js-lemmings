// FPAL.DAT order selected by a910, title/map/tribe scene entry and the result presenter.
export const ChroniclesFrontendPalette = Object.freeze({
    spsy: 0,
    sdma: 1,
    slogo: 2,
    psy: 3,
    dma: 4,
    logo: 5,
    ark: 6,
    map: 7,
    smap: 8,
    progc: 9,
    proge: 10,
    progs: 11,
    inbetwee: 12,
    success: 13,
    fail: 14,
    end1: 15,
});

export const FrontendFadeDirection = Object.freeze({ IN: "in", OUT: "out" });

/** Overlay 2:21b2/2221: every channel fades out by one or in by two DAC units per pass. */
export class ChroniclesFrontendFade {
    constructor(palette, direction) {
        if (palette.length !== 768 || !Object.values(FrontendFadeDirection).includes(direction))
            throw new RangeError("Invalid Chronicles frontend palette transition");
        this.target = Uint8Array.from(palette, (component) => component & 63);
        this.direction = direction;
        this.colors =
            direction === FrontendFadeDirection.IN ? new Uint8Array(768) : this.target.slice();
        this.finished = false;
    }

    step() {
        let changed = false;
        for (let index = 0; index < this.colors.length; index++) {
            const previous = this.colors[index];
            this.colors[index] =
                this.direction === FrontendFadeDirection.IN
                    ? Math.min(this.target[index], previous + 2)
                    : Math.max(0, previous - 1);
            changed ||= previous !== this.colors[index];
        }
        this.finished = !changed;
        return this.finished;
    }
}
