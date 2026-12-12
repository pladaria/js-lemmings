import { CollisionProbe, ProbeStatus } from "../collision.mjs";
import { LemmingPose as Pose, LemmingState as State, MotionCategory } from "../lemming-states.mjs";

/** Sucker contact uses the top two collision regions, independently of walking headroom. */
export function chooseClimbingMotion(lemming, collisions) {
    const result = {
        state: lemming.state,
        clinging: lemming.abilities.clinging,
        depth: lemming.fall.probeDepth,
    };
    if (![MotionCategory.TOOL_ACTION, MotionCategory.RESTING].includes(lemming.motion.category))
        return result;
    const { x, y } = lemming.origin;
    const ahead = x + lemming.direction * 8;
    const climbing = lemming.state === State.CLIMBING;
    const probe = (x, y) => collisions.probeColumn(x, y, CollisionProbe.FALLING_SUPPORT);
    const wall = probe(ahead, y - (climbing || lemming.motion.pose === Pose.CLIMB_BEGIN ? 12 : 10));
    const body = probe(x, y - 16);
    if ((wall.occupancy & 12) === 12 && !(body.occupancy & 12))
        return { ...result, state: State.CLIMBING };
    if (!climbing) return result;
    if (body.occupancy & 12) {
        if (lemming.motion.pose === Pose.CLIMB_BEGIN || lemming.motion.pose === Pose.CLIMB_STEP)
            return { ...result, state: State.FALLING, clinging: false };
        return result;
    }
    const clear = (sample) => sample.status === ProbeStatus.CLEAR;
    if (clear(probe(x, y - 24)) && clear(probe(x, y - 16)) && clear(probe(ahead, y - 24))) {
        const ledge = probe(ahead, y - 16);
        if (clear(ledge)) return { ...result, state: State.WALKING, depth: 1 };
        if (ledge.status === ProbeStatus.PARTIAL && ledge.occupancy === 1)
            return { ...result, state: State.WALKING, depth: 2 };
    }
    return { ...result, state: State.FALLING, clinging: false };
}
