const RETRACE_HZ = 70;
const DAC_MAX = 63;
const DAC_STEP = 2;

/** VGA routines 56e2/570c move each six-bit component toward its target by up to two. */
export class PaletteFade {
    constructor() {
        this.lookup = new Uint8Array(256);
        this.cancel();
    }
    get active() {
        return this.direction !== null;
    }
    start(direction, maximum) {
        this.direction = direction;
        this.maximum = maximum;
        this.steps = 0;
        this.elapsed = 0;
        this.previous = null;
        this.lookupStep = -1;
    }
    cancel() {
        this.direction = null;
        this.previous = null;
    }
    resetClock() {
        this.previous = null;
    }
    advance(now) {
        if (!this.active) return false;
        if (this.previous !== null) this.elapsed += Math.max(0, now - this.previous);
        this.previous = now;
        this.steps = Math.floor((this.elapsed * RETRACE_HZ) / 1000 + 1e-8);
        return this.steps * DAC_STEP >= this.maximum;
    }
    apply(surface) {
        if (!this.active) return;
        if (this.lookupStep !== this.steps) {
            const amount = this.steps * DAC_STEP;
            for (let value = 0; value < 256; value++) {
                const component = Math.round((value * DAC_MAX) / 255);
                const faded =
                    this.direction === "in"
                        ? Math.min(component, amount)
                        : Math.max(0, component - amount);
                this.lookup[value] = Math.round((faded * 255) / DAC_MAX);
            }
            this.lookupStep = this.steps;
        }
        const pixels = surface.rgba;
        for (let i = 0; i < pixels.length; i += 4) {
            pixels[i] = this.lookup[pixels[i]];
            pixels[i + 1] = this.lookup[pixels[i + 1]];
            pixels[i + 2] = this.lookup[pixels[i + 2]];
        }
    }
}
