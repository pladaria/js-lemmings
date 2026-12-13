import { chooseJumpMotion } from "../physics/jumping.mjs";
import { LemmingPose as Pose, LemmingState as State } from "../lemming-states.mjs";

const continuing = new Map([
    [Pose.JUMP_BEGIN, Pose.JUMP_RISE],
    [Pose.JUMP_RISE, Pose.JUMP_RISE_END],
    [Pose.JUMP_RISE_END, Pose.JUMP_APEX],
    [Pose.JUMP_APEX, Pose.JUMP_DESCENT_BEGIN],
    [Pose.JUMP_DESCENT_BEGIN, Pose.JUMP_DESCENT_1],
    [Pose.JUMP_DESCENT_1, Pose.JUMP_DESCENT_2],
    [Pose.JUMP_DESCENT_2, Pose.JUMP_DESCENT_3],
    [Pose.JUMP_DESCENT_3, Pose.JUMP_DESCENT_4],
    [Pose.JUMP_DESCENT_4, Pose.JUMP_DESCENT_END],
]);
const landings = new Map([
    [Pose.JUMP_APEX, Pose.JUMP_LAND_HIGH],
    [Pose.JUMP_DESCENT_1, Pose.JUMP_LAND_EARLY],
    [Pose.JUMP_DESCENT_2, Pose.JUMP_LAND_MIDDLE],
    [Pose.JUMP_DESCENT_3, Pose.JUMP_LAND_LATE],
    [Pose.JUMP_DESCENT_4, Pose.JUMP_LAND_LOW],
    [Pose.JUMP_DESCENT_END, Pose.JUMP_LAND_END],
]);

/** Overlay 2:58c3 selects the matching landing or obstruction clip for the jump's phase. */
export function advanceJump(lemming, world, motions) {
    const decision = chooseJumpMotion(lemming, world.collisions);
    lemming.state = decision.state;
    lemming.fall.probeDepth = decision.depth;
    if (decision.supportContact) world.contactSupport(lemming.origin.x, lemming.origin.y + 2);
    if (lemming.state === State.WALKING) return false;
    const previous = lemming.motion.pose;
    let next = decision.pose;
    if (next === Pose.JUMP_FINISH) next = landings.get(previous) ?? next;
    else if (next === Pose.JUMP_BUMP_BEGIN) {
        if (previous === Pose.JUMP_RISE) next = Pose.JUMP_BUMP_RISE;
        else if (previous === Pose.JUMP_APEX) next = Pose.JUMP_BUMP_APEX;
    } else next = continuing.get(previous) ?? next;
    lemming.startGroundMotion(next, motions, world);
    return true;
}
