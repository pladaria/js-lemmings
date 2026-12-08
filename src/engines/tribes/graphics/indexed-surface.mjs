/** Canvas-independent indexed composition keeps the original VGA palette changes intact. */
export class IndexedSurface {
    constructor(width = 320, height = 200) {
        this.width = width;
        this.height = height;
        this.pixels = new Uint8Array(width * height);
    }
    clear(color = 0) {
        this.pixels.fill(color);
    }
    draw(image, x, y, { transparent = false, colorOffset = 0, clip = null } = {}) {
        const left = clip?.[0] ?? 0;
        const top = clip?.[1] ?? 0;
        const right = left + (clip?.[2] ?? this.width);
        const bottom = top + (clip?.[3] ?? this.height);
        for (
            let row = Math.max(0, -y, top - y);
            row < Math.min(image.height, this.height - y, bottom - y);
            row++
        )
            for (
                let column = Math.max(0, -x, left - x);
                column < Math.min(image.width, this.width - x, right - x);
                column++
            ) {
                const source = row * image.width + column;
                if (image.mask ? !image.mask[source] : transparent && image.pixels[source] === 0)
                    continue;
                this.pixels[(row + y) * this.width + column + x] =
                    image.pixels[source] + colorOffset;
            }
    }
    drawFrame(frame, x, y, options) {
        // L2SF and LMxx store trimmed-shape offsets, not cursor hotspots (VGA:1f33).
        this.draw(frame.shape, x + frame.x, y + frame.y, options);
    }
    rgba(palette, output = new Uint8ClampedArray(this.pixels.length * 4)) {
        for (let i = 0; i < this.pixels.length; i++) {
            const color = this.pixels[i] * 3;
            for (let channel = 0; channel < 3; channel++)
                output[i * 4 + channel] = Math.round(((palette[color + channel] & 63) * 255) / 63);
            output[i * 4 + 3] = 255;
        }
        return output;
    }
}
