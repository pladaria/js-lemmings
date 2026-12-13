import { drawIndexedSprite } from "./world.mjs";

export const ChroniclesCursorKind = Object.freeze({ NORMAL: 0, ACTOR: 2, DIRECTION: 4 });

/** The VGA cursor uses the original 16x16 planar images and an eight-pixel hotspot. */
export class ChroniclesCursor {
    constructor(pictures) {
        this.pictures = pictures;
    }

    render(target, point, { kind = ChroniclesCursorKind.NORMAL, pressed = false } = {}) {
        if (!point) return;
        const image = this.pictures[kind + Number(pressed)];
        if (!image) throw new RangeError("Unknown Chronicles cursor");
        drawIndexedSprite(target, image, Math.floor(point.x) - 8, Math.floor(point.y) - 8);
    }
}
