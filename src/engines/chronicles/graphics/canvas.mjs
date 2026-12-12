/** Canvas2D presentation with explicit PCX (eight-bit) versus VGA DAC (six-bit) color handling. */
export class ChroniclesCanvas {
    constructor(canvas, effect = null) {
        this.canvas = canvas;
        this.effect = effect;
        this.context = canvas.getContext("2d", { alpha: false });
        if (!this.context) throw new Error("Canvas2D is not available");
        this.image = null;
    }

    present(frame, palette = frame.palette, paletteBits = frame.paletteBits ?? 6) {
        const { width, height, pixels } = frame;
        if (
            !Number.isInteger(width) ||
            !Number.isInteger(height) ||
            width < 1 ||
            height < 1 ||
            pixels.length !== width * height
        )
            throw new RangeError("Invalid Chronicles presentation frame");
        if (!palette || ![6, 8].includes(paletteBits))
            throw new RangeError("Invalid Chronicles presentation palette");
        if (!this.image || this.image.width !== width || this.image.height !== height) {
            this.canvas.width = width;
            this.canvas.height = height;
            this.image = this.context.createImageData(width, height);
        }
        const colors = Array.isArray(palette[0]) ? palette.flat() : palette;
        if (colors.length !== 256 * 3)
            throw new RangeError("Chronicles presentation requires a complete 256-color palette");
        const rgba = this.image.data;
        for (let pixel = 0; pixel < pixels.length; pixel++) {
            const color = pixels[pixel] * 3;
            for (let channel = 0; channel < 3; channel++) {
                const component = colors[color + channel];
                rgba[pixel * 4 + channel] =
                    paletteBits === 6 ? Math.round(((component & 63) * 255) / 63) : component;
            }
            rgba[pixel * 4 + 3] = 255;
        }
        this.context.putImageData(this.image, 0, 0);
        this.effect?.present();
    }
}
