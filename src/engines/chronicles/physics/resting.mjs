import { CollisionProbe } from "../collision.mjs";

const lowestRegion = ({ occupancy }) => (occupancy ? 32 - Math.clz32(occupancy & -occupancy) : 0);

/** Overlay 2:d76b lifts a stationary lemming out of a partially occupied body column. */
export function restingStep(lemming, collisions) {
    const { x, y } = lemming.origin;
    const lower = lowestRegion(collisions.probeColumn(x, y - 6, CollisionProbe.FALLING_SUPPORT));
    const upper = lowestRegion(collisions.probeColumn(x, y - 22, CollisionProbe.FALLING_SUPPORT));
    const stepDepth = lower && (!upper || lower < upper) ? lower : 0;
    return { stepDepth, probeDepth: stepDepth || upper };
}
