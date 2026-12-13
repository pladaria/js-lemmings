import { CollisionProbe, ProbeStatus } from "../collision.mjs";
import { FallingMotion, LemmingPose, LemmingState, WalkingMotion } from "../lemming-states.mjs";

/** Overlay 2:d28e. Floating uses a different support predicate from an ordinary fall. */
export function chooseFloatingMotion(lemming, collisions) {
    const { x, y } = lemming.origin;
    const result = {
        state: lemming.state,
        falling: lemming.fall.active,
        depth: lemming.fall.probeDepth,
        pose: lemming.motion.pose,
        umbrella: lemming.abilities.umbrella,
    };
    const water = collisions.probeColumn(x, y + 2, CollisionProbe.WATER);
    if (water.status === ProbeStatus.FULL)
        return {
            ...result,
            state: LemmingState.FALLING,
            motion: WalkingMotion.BEGIN_FALL,
            umbrella: false,
        };
    const { occupancy } = collisions.probeColumn(x, y + 2, CollisionProbe.SOLID_SUPPORT);
    result.depth = occupancy ? 32 - Math.clz32(occupancy) : 0;
    if (result.depth === 4) {
        if (result.pose === LemmingPose.UMBRELLA_FLOAT) result.pose = LemmingPose.UMBRELLA_CLOSE;
        else if (result.pose === LemmingPose.UMBRELLA_REST_FLOAT)
            result.pose = LemmingPose.UMBRELLA_REST_CLOSE;
    }
    return { ...result, motion: FallingMotion.OPEN_UMBRELLA };
}
