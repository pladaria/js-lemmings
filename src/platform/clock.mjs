/** Fixed simulation steps, independent of display refresh rate. */
export class FixedClock {
    constructor(frequency = 17) {
        this.step = 1000 / frequency;
        this.accumulator = 0;
        this.previous = null;
    }
    reset() {
        this.accumulator = 0;
        this.previous = null;
    }
    advance(now, callback, speed = 1) {
        if (this.previous === null) {
            this.previous = now;
            return;
        }
        this.accumulator += Math.max(0, now - this.previous) * speed;
        this.previous = now;
        while (this.accumulator + 1e-8 >= this.step) {
            this.accumulator -= this.step;
            callback();
        }
    }
}
