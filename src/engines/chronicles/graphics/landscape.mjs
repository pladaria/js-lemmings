import { COLLISION_CELL_HEIGHT, COLLISION_CELL_WIDTH, CollisionField } from "../collision.mjs";
import { terrainFadePixels } from "./terrain-fade.mjs";

export const LandscapeLayer = Object.freeze({
    DESTRUCTIBLE: 0,
    OBJECT: 1,
    PICKUP: 2,
    CREATURE: 3,
    TERRAIN: 4,
    BACKGROUND: 5,
});

const SOLID_TERRAIN = 0x00200000;

/** Resident 5edc controls overlap independently of a block's actual palette indices. */
export function canPaintLandscapeRegion(fields, layer) {
    if (layer === LandscapeLayer.DESTRUCTIBLE) return true;
    if (fields & SOLID_TERRAIN) return false;
    if (layer === LandscapeLayer.BACKGROUND && fields & CollisionField.OBJECT) return false;
    if (
        (layer === LandscapeLayer.OBJECT || layer >= LandscapeLayer.BACKGROUND) &&
        fields & CollisionField.PICKUP
    )
        return false;
    return true;
}

/** Indexed terrain pixels stay separate from the original coarse collision grid. */
export class ChroniclesLandscape {
    constructor(width, height, collisions) {
        this.width = width;
        this.height = height;
        this.pixels = new Uint8Array(width * height);
        this.collisions = collisions;
    }

    /** Resident 4a22/4906 replaces block pixels directly, independently of collision layers. */
    replaceBlock(column, row, image, { fade, remaining } = {}) {
        const left = column * COLLISION_CELL_WIDTH;
        const top = row * COLLISION_CELL_HEIGHT;
        for (const pixel of terrainFadePixels(fade, remaining)) {
            const x = left + (pixel % COLLISION_CELL_WIDTH);
            const y = top + Math.floor(pixel / COLLISION_CELL_WIDTH);
            if (x >= 0 && x < this.width && y >= 0 && y < this.height)
                this.pixels[y * this.width + x] = image ? image.pixels[pixel] : 0;
        }
    }

    /** Paint full 8x2 blocks, including black pixels; sparse/dense transparency is in the mask. */
    draw(image, x, y, layer = LandscapeLayer.DESTRUCTIBLE) {
        if (x % COLLISION_CELL_WIDTH || y % COLLISION_CELL_HEIGHT)
            throw new RangeError(
                "Chronicles landscape drawing must align with its original blocks",
            );
        for (let top = 0; top < image.height; top += COLLISION_CELL_HEIGHT)
            for (let left = 0; left < image.width; left += COLLISION_CELL_WIDTH) {
                const destinationX = x + left,
                    destinationY = y + top;
                if (
                    destinationX < 0 ||
                    destinationY < 0 ||
                    destinationX >= this.width ||
                    destinationY >= this.height ||
                    !canPaintLandscapeRegion(this.collisions.at(destinationX, destinationY), layer)
                )
                    continue;
                for (let row = 0; row < COLLISION_CELL_HEIGHT; row++)
                    for (let column = 0; column < COLLISION_CELL_WIDTH; column++) {
                        if (
                            destinationX + column >= this.width ||
                            destinationY + row >= this.height
                        )
                            continue;
                        const source = (top + row) * image.width + left + column;
                        if (image.mask[source])
                            this.pixels[(destinationY + row) * this.width + destinationX + column] =
                                image.pixels[source];
                    }
            }
    }
}
