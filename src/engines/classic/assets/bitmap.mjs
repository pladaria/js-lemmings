/** Decode an original planar bitmap, with an explicit mask or zero transparency. */
export function bitmap(
    data,
    width,
    height,
    planes,
    offset,
    palette,
    maskOffset = null,
    transparent = false,
) {
    const size = (width * height) / 8,
        rgba = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i++) {
        const b = i >>> 3,
            bit = 128 >>> (i & 7);
        let color = 0;
        for (let p = 0; p < planes; p++) if (data[offset + p * size + b] & bit) color |= 1 << p;
        const rgb = palette[color] ?? [0, 0, 0];
        rgba.set(
            [
                ...rgb,
                maskOffset !== null
                    ? data[maskOffset + b] & bit
                        ? 255
                        : 0
                    : transparent && color === 0
                      ? 0
                      : 255,
            ],
            i * 4,
        );
    }
    return { width, height, rgba };
}
