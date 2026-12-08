/** PROCESS:0a44. Keep this stream across level restarts, as the original engine does. */
export class TribesRandom {
    constructor(seed) {
        if (!Number.isInteger(seed) || seed < 0 || seed > 0xffff)
            throw new RangeError("Invalid Tribes random seed");
        this.seed = seed;
    }

    next() {
        this.seed = (this.seed * 0x5e5 + 0x29) & 0xffff;
        return this.seed;
    }
}
