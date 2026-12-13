const HORIZONTAL_MARGIN = 16;
const VERTICAL_MARGIN = 2;

/** Overlay 2:7b54 keeps edge clipping separate from the actor's current behavior. */
export function actorBoundaries(lemming, width, height) {
    const { x, y } = lemming.origin;
    const size = lemming.motion.height;
    const top = y - size + VERTICAL_MARGIN;
    const bottom = height - VERTICAL_MARGIN;
    const horizontalDeath = x >= width || x < -HORIZONTAL_MARGIN;
    const verticalDeath = top >= bottom || top <= -size;
    const outside =
        (x > width - HORIZONTAL_MARGIN && lemming.direction > 0) ||
        (x < 0 && lemming.direction < 0) ||
        top > bottom - size ||
        top <= -size;
    return { outside, deathCues: Number(horizontalDeath) + Number(verticalDeath) };
}
