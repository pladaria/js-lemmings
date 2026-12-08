/** VGA:3569/3433. Gameplay replaces colors 128..147 and mirrors the style's first 16. */
export function createGameplayPalette(stylePalette, gameplayColors, { mono = false } = {}) {
    if (stylePalette.length !== 768 || gameplayColors.length !== 60)
        throw new RangeError("Invalid Tribes gameplay palette");
    const palette = Uint8Array.from(stylePalette);
    palette.set(gameplayColors, 128 * 3);
    palette.set(palette.subarray(0, 16 * 3), 148 * 3);
    const first = palette.slice(149 * 3, 150 * 3);
    palette.copyWithin(149 * 3, 150 * 3, 151 * 3);
    palette.set(first, 150 * 3);
    if (mono)
        for (let offset = 0; offset < palette.length; offset += 3) {
            // Preserve the DOS integer weights, including its 255/256 white coefficient.
            const gray =
                (palette[offset] * 76 + palette[offset + 1] * 151 + palette[offset + 2] * 28) >> 8;
            palette.fill(gray, offset, offset + 3);
        }
    return palette;
}

/** VGA:34bb. Each update changes every DAC component by at most four units. */
export class TribesPaletteFade {
    constructor(target) {
        this.target = Uint8Array.from(target);
        this.colors = new Uint8Array(target.length);
        this.mode = "target";
    }
    fadeIn(target = this.target) {
        this.target.set(target);
        this.mode = "target";
    }
    fadeOut() {
        this.mode = "black";
    }
    flashWhite() {
        this.mode = "white";
    }
    /** VGA:36f6 rotates RGB entries 145..147 in both the fade target and current DAC colors. */
    cycleOutline(palette = this.colors) {
        for (const colors of palette === this.target ? [palette] : [this.target, palette]) {
            const first = colors.slice(145 * 3, 146 * 3);
            colors.copyWithin(145 * 3, 146 * 3, 148 * 3);
            colors.set(first, 147 * 3);
        }
    }
    step() {
        let changed = false;
        for (let index = 0; index < this.colors.length; index++) {
            const target =
                this.mode === "white" ? 63 : this.mode === "black" ? 0 : this.target[index];
            const value = this.colors[index];
            if (value === target) continue;
            this.colors[index] += Math.sign(target - value) * Math.min(4, Math.abs(target - value));
            changed = true;
        }
        // The DOS fade flag clears on the first update that finds all components equal.
        return changed;
    }
}
