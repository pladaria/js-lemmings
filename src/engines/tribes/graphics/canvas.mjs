/** The native indexed engine presents through Canvas2D before the shared optional CRT pass. */
export class TribesCanvas {
    constructor(canvas, effect) {
        this.canvas = canvas;
        this.effect = effect;
        canvas.width = 320;
        canvas.height = 200;
        this.context = canvas.getContext("2d", { alpha: false });
        if (!this.context) throw new Error("Canvas2D is not available");
        this.image = this.context.createImageData(320, 200);
    }

    present(surface, palette) {
        surface.rgba(palette, this.image.data);
        this.context.putImageData(this.image, 0, 0);
        this.effect?.present();
    }
}
