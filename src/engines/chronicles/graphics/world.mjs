import { TOOL_DIRECTIONS } from "../tool-selection.mjs";
import { ProjectileKind } from "../projectiles.mjs";

const DIRECTION_ARROW_FIRST = 1231;
const DIRECTION_ARROW_COUNT = 8;
const DIRECTION_MARKER_OFFSETS = [
    [0, -14],
    [10, -10],
    [14, 0],
    [10, 10],
    [0, 14],
    [-10, 10],
    [-14, 0],
    [-10, -10],
];

/** Indexed sprite composition preserves opaque zeroes and explicit CMP skips separately. */
export function drawIndexedSprite(
    target,
    image,
    x,
    y,
    { remap = null, width = image?.width, height = image?.height, hiddenBottom = 0 } = {},
) {
    if (!image) throw new RangeError("Missing Chronicles sprite");
    const left = Math.max(0, -x);
    const top = Math.max(0, -y);
    const right = Math.min(image.width, width, target.width - x);
    const bottom = Math.min(image.height - hiddenBottom, height, target.height - y);
    for (let row = top; row < bottom; row++)
        for (let column = left; column < right; column++) {
            const source = row * image.width + column;
            if (!image.mask[source]) continue;
            const color = image.pixels[source];
            target.pixels[(y + row) * target.width + x + column] = remap ? remap[color] : color;
        }
}

/** Original 772b order: background effects, actors, selected actor, foreground effects, enemies. */
export class ChroniclesWorldRenderer {
    constructor(banks) {
        this.banks = banks;
        this.frame = null;
    }

    sprite(target, bank, sprite, x, y, options = {}) {
        const image = this.banks.get(bank)?.[sprite];
        if (!image) throw new RangeError(`Unknown Chronicles sprite ${bank}:${sprite}`);
        drawIndexedSprite(target, image, x, y, options);
    }

    render(world, viewport, { selectedActor = null, directionSelection = null } = {}) {
        const { width, height, x, y } = viewport;
        if (!this.frame || this.frame.width !== width || this.frame.height !== height)
            this.frame = { width, height, pixels: new Uint8Array(width * height) };
        const frame = this.frame;
        const landscape = world.scene.landscape;
        for (let row = 0; row < height; row++)
            frame.pixels.set(
                landscape.pixels.subarray(
                    (y + row) * landscape.width + x,
                    (y + row) * landscape.width + x + width,
                ),
                row * width,
            );
        const effect = (effect) => {
            if (effect.frame)
                this.sprite(
                    frame,
                    effect.spriteBank,
                    effect.frame.sprite,
                    effect.x - x,
                    effect.y - y,
                    { width: effect.width, height: effect.height },
                );
        };
        const actor = (actor, remap = null) => {
            if (actor.frame)
                this.sprite(frame, 1, actor.frame.sprite, actor.motion.x - x, actor.motion.y - y, {
                    remap,
                    width: 16,
                    height: actor.motion.height,
                });
        };
        for (const entry of world.motionEffects.active) if (entry.behindActors) effect(entry);
        for (const entry of world.lemmings) if (entry !== selectedActor) actor(entry);
        if (selectedActor && world.lemmings.includes(selectedActor))
            actor(selectedActor, world.level.tribe.colorRemap);
        for (const entry of world.motionEffects.active) if (!entry.behindActors) effect(entry);
        for (const entry of world.creatures) {
            if (!entry.frame) continue;
            this.sprite(
                frame,
                entry.motion.spriteBank,
                entry.frame.sprite,
                entry.motion.x - x,
                entry.motion.y - y,
                { width: entry.motion.width, height: entry.motion.height },
            );
        }
        if (directionSelection?.visible && directionSelection.direction !== null) {
            const index = TOOL_DIRECTIONS.indexOf(directionSelection.direction);
            if (index < 0) throw new RangeError("Invalid Chronicles direction marker");
            // Overlay 2:8310 positions the original sixteen-pixel directional arrows.
            const [dx, dy] = DIRECTION_MARKER_OFFSETS[index];
            const actor = directionSelection.actor;
            this.sprite(
                frame,
                1,
                DIRECTION_ARROW_FIRST +
                    index +
                    (directionSelection.permitted ? 0 : DIRECTION_ARROW_COUNT),
                actor.motion.x + dx - x,
                actor.motion.y + dy - y,
            );
        }
        // Original ed9b draws projectiles after the actor/creature pass.
        for (const projectile of world.projectiles.active)
            this.sprite(
                frame,
                projectile.kind === ProjectileKind.HADOKEN ? 1 : 2,
                projectile.sprite,
                projectile.x - projectile.anchorX - x,
                projectile.y - projectile.anchorY - y,
                { hiddenBottom: projectile.waterDepth ?? 0 },
            );
        frame.palette = world.ending?.fade?.colors ?? world.level.palette;
        return frame;
    }
}
