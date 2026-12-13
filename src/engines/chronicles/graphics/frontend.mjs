import { drawFrontendOutline } from "./frontend-outline.mjs";
import { drawIndexedSprite } from "./world.mjs";

/** DEL frontend pictures use bottom-anchored coordinates, like the original graphics library. */
export class ChroniclesFrontendArt {
    constructor(banks) {
        this.banks = banks;
        this.images = new Map();
    }

    image(bank, index, width, height) {
        const key = `${bank}:${index}:${width}:${height}`;
        if (!this.images.has(key)) {
            const pictures = this.banks[bank];
            if (!pictures) throw new RangeError(`Unknown Chronicles frontend bank: ${bank}`);
            this.images.set(key, pictures.picture(index, width, height));
        }
        return this.images.get(key);
    }

    drawOutline(target, name, color) {
        const points = this.banks.outlines[name];
        if (!points) throw new RangeError(`Unknown Chronicles frontend outline: ${name}`);
        drawFrontendOutline(target, points, color);
    }

    draw(target, [bank, index, x, bottom, width, height]) {
        drawIndexedSprite(target, this.image(bank, index, width, height), x, bottom - height + 1);
    }
}

export function pictureFrame(picture) {
    return {
        width: picture.width,
        height: picture.height,
        pixels: picture.pixels.slice(),
        palette: picture.palette,
        paletteBits: picture.paletteBits ?? 8,
    };
}
