import { ObjectGraphicFlags, CellFlags } from "./map-flags.mjs";
import { createTribesObjects } from "./objects.mjs";
import { TribesTerrain } from "./terrain.mjs";

/** Mutable world data, separate from immutable edition resources and campaign saves. */
export class TribesWorld {
    constructor({ level, style, common, palette }) {
        this.level = level;
        this.style = style;
        this.common = common;
        this.palette = Uint8Array.from(palette);
        this.restart();
    }

    restart() {
        this.terrain = new TribesTerrain(this.level, this.style);
        const expanded = createTribesObjects(this.level, this.style, this.terrain);
        this.objects = expanded.objects;
        this.collisionObjects = expanded.collisionObjects;
        // VGA:32c8 aligns the initial horizontal map origin to a complete terrain block.
        this.camera = { x: this.level.camera.x & ~15, y: this.level.camera.y };
        this.skillCounts = Uint8Array.from(this.level.skillCounts);
        this.timeSeconds = this.level.timeSeconds;
        this.secondTicksLeft = 15;
    }

    /** L2:0694 counts simulation updates, including each of the three fast-forward steps. */
    tickCountdown() {
        if (--this.secondTicksLeft !== 0) return;
        this.secondTicksLeft = 15;
        this.timeSeconds = Math.max(0, this.timeSeconds - 1);
    }

    addInternalTerrain(animation, frame, x, y) {
        this.editTerrain(this.common.internal, animation, frame, x, y, false);
    }

    removeMaskedTerrain(animation, frame, x, y) {
        this.editTerrain(this.common.masks, animation, frame, x, y, true);
    }

    editTerrain(bank, animation, frame, x, y, erase) {
        const image = bank.animations[animation]?.[frame];
        if (!image) throw new RangeError(`Unknown terrain mask ${animation}:${frame}`);
        this.terrain.editFrame(image, x, y, { erase });
    }

    /** VGA:0938/0534 changes the animated background without rebuilding the level's solid mask. */
    paintObjectBlocks(part) {
        const animation =
            this.style.animations[part.graphic & ObjectGraphicFlags.ANIMATION_INDEX_MASK];
        const frame = animation.frames[part.frame];
        const storeBlock =
            !(
                part.graphic &
                (ObjectGraphicFlags.PRESERVE_BLOCK_INDEX | ObjectGraphicFlags.AUTO_ANIMATE)
            ) || part.graphic & ObjectGraphicFlags.UPDATE_BACKGROUND;
        for (let row = 0; row < animation.height; row++)
            for (let column = 0; column < animation.width; column++) {
                const block = frame[row * animation.width + column];
                const x = (part.x & ~15) + column * 16;
                const y = (part.y & ~7) + row * 8;
                const cell = this.terrain.cellAt(x, y);
                if (!cell) continue;
                if (storeBlock) cell.block = block;
                const image = this.style.blocks[block];
                for (let dy = 0; dy < 8; dy++)
                    for (let dx = 0; dx < 16; dx++) {
                        const index = this.terrain.index(x + dx, y + dy);
                        if (cell.flags & CellFlags.SCENERY && this.terrain.solid[index]) continue;
                        this.terrain.pixels[index] = image.pixels[dy * 16 + dx];
                        if (part.graphic & ObjectGraphicFlags.UPDATE_BACKGROUND)
                            this.terrain.background[index] = image.pixels[dy * 16 + dx];
                    }
            }
    }

    /** L2:14b2 and VGA:2e25/456c: the visible window excludes the 16-pixel map border. */
    get viewportOrigin() {
        return { x: this.camera.x + 16, y: this.camera.y + 16 };
    }

    /** L2:38f5/39c2/3a72/3ade scroll by eight pixels within the level's actual limits. */
    scroll(horizontal, vertical) {
        this.panTo(
            this.camera.x + Math.sign(horizontal) * 8,
            this.camera.y + Math.sign(vertical) * 8,
        );
    }

    /** Browser drag/wheel controls may address individual pixels within the original limits. */
    panTo(x, y) {
        const { bounds } = this.level;
        this.camera.x = Math.max(bounds.left, Math.min(bounds.right, Math.round(x)));
        this.camera.y = Math.max(bounds.top, Math.min(bounds.bottom, Math.round(y)));
    }

    drawTerrain(surface, x = this.viewportOrigin.x, y = this.viewportOrigin.y) {
        surface.clear();
        surface.draw(this.terrain, -x, -y);
    }
}
