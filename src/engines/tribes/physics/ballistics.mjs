/** PROCESS:b8b3. Launches clamp both integer velocities and reset their separate timers. */
export function launchLemming(lemming, vx, vy, gravityDelays) {
    const motion = lemming.motion;
    motion.vx = Math.max(-8, Math.min(8, vx));
    motion.vy = Math.max(-8, Math.min(8, vy));
    motion.dragTicks = 7;
    motion.gravityTicks = gravityDelays[Math.abs(motion.vy)];
    lemming.fall.distance = 0;
}

/** PROCESS:b903. Drag never reduces a nonzero horizontal velocity below one pixel/update. */
export function advanceBallistics(lemming, gravityDelays) {
    const motion = lemming.motion;
    const target = { x: lemming.x + motion.vx, y: lemming.y + motion.vy };
    if (Math.abs(motion.vx) > 1 && --motion.dragTicks < 0) {
        motion.vx -= Math.sign(motion.vx);
        motion.dragTicks = 7;
    }
    if (motion.vy >= 0) lemming.fall.distance += motion.vy;
    else lemming.fall.distance = 0;
    if (--motion.gravityTicks < 0) {
        motion.vy = Math.min(8, motion.vy + 1);
        motion.gravityTicks = gravityDelays[Math.abs(motion.vy)];
    }
    return target;
}

/**
 * PROCESS:3a79. Step vertically, then horizontally, testing feet before the head.
 * This deliberately differs from a swept rectangle or a conventional line rasterizer.
 */
export function traceBallistics(terrain, x, y, target, height = 9) {
    let lastFree = { x, y };
    while (x !== target.x || y !== target.y) {
        lastFree = { x, y };
        if (y !== target.y) {
            y += Math.sign(target.y - y);
            if (terrain.has(x, y)) return { x, y, lastFree, kind: "feet" };
        }
        if (x !== target.x) {
            x += Math.sign(target.x - x);
            if (terrain.has(x, y)) return { x, y, lastFree, kind: "feet" };
        }
        if (terrain.has(x, y - height)) return { x, y, lastFree, kind: "head" };
    }
    return { x, y, lastFree, kind: "clear" };
}

/** PROCESS:3ad9. Remove the untraveled part of this update from the accumulated fall. */
export function correctFallDistance(lemming, targetY, reachedY) {
    if (reachedY < targetY)
        lemming.fall.distance = Math.max(0, lemming.fall.distance - targetY + reachedY);
}
