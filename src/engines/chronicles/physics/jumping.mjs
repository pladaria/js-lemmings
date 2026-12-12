import { CollisionProbe, ProbeStatus } from "../collision.mjs";
import { LemmingPose as Pose, LemmingState as State } from "../lemming-states.mjs";

const highestRegion = ({ occupancy }) => (occupancy ? 32 - Math.clz32(occupancy) : 0);

/** Overlay 2:ce2f. Resource displacements and clearance checks at each jump clip boundary. */
export function chooseJumpMotion(lemming, collisions) {
    const { x, y } = lemming.origin;
    const ahead = x + lemming.direction * 8;
    const pose = lemming.motion.pose;
    const result = {
        state: lemming.state,
        pose: lemming.nextPose,
        depth: lemming.fall.probeDepth,
        supportContact: false,
    };
    const clear = (px, py) =>
        collisions.probeColumn(px, py, CollisionProbe.FALLING_SUPPORT).status === ProbeStatus.CLEAR;
    const support = (px, py) => {
        result.depth = highestRegion(
            collisions.probeColumn(px, py, CollisionProbe.FALLING_SUPPORT),
        );
        return result.depth === 4;
    };
    const riseOrBump = (px, py) =>
        clear(px, py) && clear(px, py + 8) ? Pose.JUMP_RISE : Pose.JUMP_BUMP_BEGIN;
    if (pose < Pose.JUMP_BEGIN || pose > Pose.JUMP_BUMP_APEX) {
        result.depth = highestRegion(
            collisions.probeColumn(x, y + 2, CollisionProbe.SUPPORT_CONTACT),
        );
        result.supportContact = result.depth === 4;
        if (clear(ahead, y - 22) && clear(ahead, y - 14) && clear(ahead, y - 8))
            result.pose = Pose.JUMP_BEGIN;
        else result.state = State.WALKING;
    } else if (pose === Pose.JUMP_BEGIN) result.pose = riseOrBump(x, y - 14);
    else if (pose === Pose.JUMP_RISE) result.pose = riseOrBump(ahead, y - 14);
    else if (pose === Pose.JUMP_RISE_END || pose === Pose.JUMP_DESCENT_BEGIN)
        result.pose = Pose.JUMP_RISE;
    else if (pose === Pose.JUMP_APEX) {
        if (support(x, y)) result.pose = Pose.JUMP_FINISH;
        else if (support(x, y + 2)) result.pose = Pose.JUMP_RISE;
        else
            result.pose =
                clear(ahead, y - 14) && clear(ahead, y - 6) && clear(ahead, y - 4)
                    ? Pose.JUMP_RISE
                    : Pose.JUMP_BUMP_BEGIN;
    } else if ([Pose.JUMP_DESCENT_1, Pose.JUMP_DESCENT_3, Pose.JUMP_DESCENT_4].includes(pose))
        result.pose = support(x, y) ? Pose.JUMP_FINISH : Pose.JUMP_RISE;
    else if (pose === Pose.JUMP_DESCENT_2)
        result.pose = support(ahead, y) ? Pose.JUMP_FINISH : Pose.JUMP_RISE;
    else if (pose === Pose.JUMP_DESCENT_END)
        result.pose = support(x, y + 2) ? Pose.JUMP_FINISH : Pose.JUMP_DROP;
    return result;
}
