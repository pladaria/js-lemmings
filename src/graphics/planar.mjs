/** Convert VGA's planar pixel layout into a platform-independent RGBA bitmap. */
export function decodePlanar(
    data,
    { width, height, offset = 0, planes, maskOffset, palette, paletteBase = 0 },
) {
    if (
        !Number.isInteger(width) ||
        width <= 0 ||
        !Number.isInteger(height) ||
        height <= 0 ||
        width % 8 !== 0 ||
        !Number.isInteger(planes) ||
        planes < 1 ||
        planes > 4
    ) {
        throw new Error("Invalid bitmap dimensions or planes");
    }
    const rowBytes = width / 8;
    const planeSize = rowBytes * height;
    if (
        offset < 0 ||
        offset + planeSize * planes > data.length ||
        maskOffset < 0 ||
        maskOffset + planeSize > data.length ||
        palette.length < paletteBase + (1 << planes)
    ) {
        throw new Error("Bitmap exceeds resource bounds");
    }
    const rgba = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const byteIndex = y * rowBytes + (x >>> 3);
            const bit = 0x80 >>> (x & 7);
            const pixel = (y * width + x) * 4;
            let index = 0;
            for (let p = 0; p < planes; p++) {
                if (data[offset + planeSize * p + byteIndex] & bit) index |= 1 << p;
            }
            const [r, g, b] = palette[paletteBase + index];
            rgba[pixel] = r;
            rgba[pixel + 1] = g;
            rgba[pixel + 2] = b;
            rgba[pixel + 3] = data[maskOffset + byteIndex] & bit ? 255 : 0;
        }
    }
    return { width, height, rgba };
}
