import { LemmingState } from "../lemming-states.mjs";
import { hasPermanentSkill } from "../lemming.mjs";

/** VGA:1ef3/1f5c. Both sprite artwork and optimized walking poses use original palette roles. */
export class TribesLemmingGraphics {
    constructor(common, tables) {
        this.animations = common.lemmings;
        this.internal = common.internal;
        this.masks = common.masks;
        this.explosions = tables.explosionFrames;
        this.skiPaths = tables.skiPaths;
        this.walkers = tables.walkingPoses.map((pixels) => ({
            width: 6,
            height: 10,
            pixels: Uint8Array.from(pixels),
        }));
        this.permanentWalkers = this.walkers.map((shape) => ({
            ...shape,
            pixels: shape.pixels.map((color) => (color === 1 ? 2 : color === 2 ? 1 : color)),
        }));
    }

    /** The caller supplies a viewport surface and its origin in terrain coordinates. */
    draw(surface, lemming, originX = 0, originY = 0) {
        if (!lemming.active || lemming.animation.hidden) return;
        const { animation } = lemming;
        const permanent = hasPermanentSkill(lemming);
        const x = lemming.x + animation.offsetX - originX;
        const y = lemming.y + animation.offsetY - originY;
        if (animation.sprite === 0) {
            const poses = permanent ? this.permanentWalkers : this.walkers;
            const shape = poses[animation.frame];
            if (!shape) throw new RangeError(`Unknown walking pose ${animation.frame}`);
            surface.draw(shape, x - 1, y, { transparent: true });
            return;
        }
        const frames = this.animations.get(animation.sprite);
        // PROCESS:3d44 retains frame 27 for the arrival update. Its original extra frame pointer
        // aliases the LM81 header and yields a zero-width shape; the actor is invisible that tick.
        if (
            lemming.state === LemmingState.TELEPORTING &&
            lemming.teleport.arriving &&
            animation.frame === frames.length
        )
            return;
        const index = animation.frame + (lemming.direction < 0 ? animation.directionFrames : 0);
        const frame = frames?.[index];
        if (!frame) throw new RangeError(`Unknown lemming sprite ${animation.sprite}:${index}`);
        // The tint routine adds 148 to every opaque pixel; mirrored colors 149/150 are swapped.
        surface.drawFrame(frame, x, y, { colorOffset: permanent ? 148 : 0 });
    }

    /** PROCESS:0a6f..0bbb. Auxiliary sprites and particles are independent of actor visibility. */
    drawEffects(surface, lemming, originX = 0, originY = 0) {
        if (!lemming.active) return;
        if (lemming.state === LemmingState.SKIING || lemming.state === LemmingState.SKI_AIRBORNE) {
            for (const [dx, dy] of this.skiPaths[lemming.rolling.lean]) {
                const px = lemming.x + (dx - 7) * lemming.direction - originX;
                const py = lemming.y - 8 + dy - originY;
                if (px >= 0 && px < surface.width && py >= 0 && py < surface.height)
                    surface.pixels[py * surface.width + px] = 4;
            }
        }
        if (lemming.state === LemmingState.JETPACKING)
            surface.drawFrame(
                this.internal.animations[22][lemming.flight.cycle],
                lemming.x - 7 - originX,
                lemming.y - 2 - originY,
            );
        if (lemming.state === LemmingState.FLAME_THROWING)
            surface.drawFrame(
                this.internal.animations[17][
                    (lemming.flame.cycle & 3) + (lemming.direction < 0 ? 4 : 0)
                ],
                lemming.x - (lemming.direction < 0 ? 32 : 0) - originX,
                lemming.y - 12 - originY,
            );
        if (lemming.state === LemmingState.POLE_VAULTING)
            for (const { x, y } of lemming.pole.pixels) {
                const px = x - originX;
                const py = y - originY;
                if (px >= 0 && px < surface.width && py >= 0 && py < surface.height)
                    surface.pixels[py * surface.width + px] = 4;
            }
        if (lemming.attachment) {
            const { sprite, frame, x, y } = lemming.attachment;
            surface.drawFrame(this.internal.animations[sprite][frame], x - originX, y - originY);
        }
        if (lemming.state === LemmingState.LASERING && lemming.laser.beam) {
            const { x, y, length, frame } = lemming.laser.beam;
            for (let segment = 0; segment < length; segment++)
                surface.drawFrame(
                    this.internal.animations[16][frame],
                    x - originX,
                    y - segment * 8 - originY,
                );
        }
        const { animation, bomb, x, y } = lemming;
        if (bomb.ticksLeft !== null) {
            const frame = this.internal.animations[15][bomb.ticksLeft >> 4];
            const offset =
                lemming.state === LemmingState.WALKING || lemming.state === LemmingState.FALLING
                    ? 6
                    : 0;
            surface.drawFrame(
                frame,
                x + animation.offsetX - offset - originX,
                y + animation.offsetY - 7 - originY,
            );
        }
        if (lemming.state !== LemmingState.EXPLODING || animation.frame < 16) return;
        if (animation.frame === 16) {
            surface.drawFrame(this.internal.animations[10][0], x - 13 - originX, y - 14 - originY);
            return;
        }
        const points = this.explosions[animation.frame - 17];
        if (!points) throw new RangeError(`Unknown explosion frame ${animation.frame}`);
        for (const [dx, dy, color] of points) {
            const px = x + dx - originX;
            const py = y + dy - originY;
            if (px >= 0 && px < surface.width && py >= 0 && py < surface.height)
                surface.pixels[py * surface.width + px] = color;
        }
    }
}
