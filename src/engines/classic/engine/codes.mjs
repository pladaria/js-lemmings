/** Original VGA access-code algorithm with edition-specific seeds and level bounds. */
export class AccessCodes {
    constructor(seed, levelCount) {
        this.seed = seed;
        this.levelCount = levelCount;
    }
    encode(level, percent = 0, variant = 0) {
        if (
            !Number.isInteger(level) ||
            level < 0 ||
            level >= this.levelCount ||
            !Number.isInteger(percent) ||
            percent < 0 ||
            percent > 100 ||
            !Number.isInteger(variant) ||
            variant < 0 ||
            variant > 15
        )
            throw new RangeError("Invalid access-code fields");
        const b = this.seed.slice(0, 10),
            l = level,
            p = percent,
            v = variant;
        b[0] |= ((l & 1) << 3) | ((v & 1) << 1) | ((p & 1) << 2);
        b[1] |= ((l & 2) << 1) | ((p & 2) >>> 1);
        b[2] |= (l & 4) | ((v & 2) >>> 1) | ((p & 4) >>> 1);
        b[3] |= ((l & 8) >>> 3) | ((p & 8) >>> 2);
        b[4] |= ((l & 16) >>> 3) | ((v & 4) >>> 2) | ((p & 16) >>> 1);
        b[5] |= ((l & 32) >>> 5) | ((v & 8) >>> 2) | ((p & 32) >>> 3);
        b[6] |= ((l & 192) >>> 4) | ((p & 64) >>> 6);
        b[7] += l & 15;
        b[8] += l >>> 4;
        b[9] += b.slice(0, 9).reduce((a, v) => a + v, 0) & 15;
        for (let i = 0; i < 8 - (l & 7); i++) b.unshift(...b.splice(6, 1));
        return String.fromCharCode(...b);
    }
    decode(input) {
        const code = input.toUpperCase();
        if (!/^[A-Z]{10}$/.test(code)) return null;
        const b = [...code].map((x) => x.charCodeAt(0)),
            seed = this.seed;
        if ((b.slice(0, 9).reduce((a, v) => a + v, 0) & 15) + seed[9] !== b[9]) return null;
        const level = ((b[7] - seed[7]) & 15) | (((b[8] - seed[8]) & 15) << 4);
        if (level >= this.levelCount) return null;
        for (let i = 0; i < 8 - (level & 7); i++) b.splice(6, 0, b.shift());
        const actual =
            ((b[0] >>> 3) & 1) |
            ((b[1] >>> 1) & 2) |
            (b[2] & 4) |
            ((b[3] << 3) & 8) |
            ((b[4] << 3) & 16) |
            ((b[5] << 5) & 32) |
            ((b[6] << 4) & 192);
        if (actual !== level) return null;
        return {
            level,
            variant: ((b[0] >>> 1) & 1) | ((b[2] << 1) & 2) | ((b[4] << 2) & 4) | ((b[5] << 2) & 8),
        };
    }
}
