import { CollisionProbe, ProbeStatus } from "../collision.mjs";
import {
    FallingMotion,
    LemmingPose,
    LemmingState,
    MotionCategory,
    WalkingMotion,
} from "../lemming-states.mjs";

const highestRegion = ({ occupancy }) => (occupancy ? 32 - Math.clz32(occupancy) : 0);
const lowestRegion = ({ occupancy }) => (occupancy ? 32 - Math.clz32(occupancy & -occupancy) : 0);
const clear = ({ status }) => status === ProbeStatus.CLEAR;

/** Overlay 2:c91a. Call after object contact processing, at a completed motion boundary. */
export function chooseWalkingMotion(lemming, collisions, contacts = null) {
    contacts?.process(lemming);
    const { x, y } = lemming.origin;
    const { category, pose } = lemming.motion;
    const result = {
        state: lemming.state,
        falling: lemming.fall.active,
        depth: lemming.fall.probeDepth,
        supportContact: false,
    };
    const choose = (motion, changes = {}) => ({ ...result, ...changes, motion });
    if (lemming.state === LemmingState.TRIGGERED) return choose(WalkingMotion.CONTINUE);

    const support = collisions.probeColumn(x, y + 2, CollisionProbe.WALKING_SUPPORT);
    const contact = collisions.probeColumn(x, y + 2, CollisionProbe.SUPPORT_CONTACT);
    result.depth = highestRegion(contact);
    result.supportContact = result.depth === 4;

    if (support.status !== ProbeStatus.FULL) {
        if (clear(support)) {
            const lower = collisions.probeColumn(x, y + 10, CollisionProbe.WALKING_SUPPORT);
            result.depth = highestRegion(lower);
            if (result.depth !== 4) {
                if (pose === LemmingPose.REST || pose === LemmingPose.TOOL_REST)
                    return choose(FallingMotion.DROP, {
                        state: LemmingState.FALLING,
                        falling: true,
                        depth: 2,
                    });
                if (pose === LemmingPose.BLOCK) return choose(WalkingMotion.RELEASE_BLOCK);
                return choose(WalkingMotion.BEGIN_FALL, {
                    state: LemmingState.FALLING,
                    falling: true,
                });
            }
            return choose(WalkingMotion.STEP_DOWN);
        }
        result.depth = highestRegion(support);
        if (result.depth !== 4 && pose !== LemmingPose.LAND_RECOVERY)
            return choose(WalkingMotion.STEP_DOWN, { depth: 4 - result.depth });
    }

    const ahead = x + lemming.direction * 8;
    const chestY = y - 14;
    const obstacle = collisions.probeColumn(ahead, chestY, CollisionProbe.BLOCKING_OBJECT);
    const chest = collisions.probeColumn(ahead, chestY, CollisionProbe.WALKING_SUPPORT);
    if (clear(obstacle) && clear(chest)) {
        const overhead = collisions.probeColumn(ahead, chestY - 8, CollisionProbe.WALKING_SUPPORT);
        const footObstacle = collisions.probeColumn(
            ahead,
            chestY + 8,
            CollisionProbe.STEP_OBSTRUCTION,
        );
        if (clear(footObstacle)) {
            const step = collisions.probeColumn(ahead, chestY + 8, CollisionProbe.WALKING_SUPPORT);
            const head = collisions.probeColumn(x, chestY - 8, CollisionProbe.WALKING_SUPPORT);
            const headObstacle = collisions.probeColumn(
                x,
                chestY - 8,
                CollisionProbe.BLOCKING_OBJECT,
            );
            if (!clear(step) && step.status !== ProbeStatus.STOPPED) {
                const stepHeight = highestRegion(step);
                result.depth = lowestRegion(overhead);
                if (result.depth > stepHeight || result.depth === 0) {
                    result.depth = lowestRegion(head);
                    if ((result.depth > stepHeight || result.depth === 0) && clear(headObstacle))
                        return choose(WalkingMotion.STEP_UP, { depth: stepHeight });
                }
            } else if (clear(step)) {
                result.depth = highestRegion(support);
                if (result.depth === 4 || pose === LemmingPose.LAND_RECOVERY)
                    return choose(WalkingMotion.WALK);
            }
        }
    }

    const behind = x - lemming.direction * 8;
    const rearChest = collisions.probeColumn(behind, chestY, CollisionProbe.WALKING_SUPPORT);
    const rearFeet = collisions.probeColumn(behind, chestY + 8, CollisionProbe.WALKING_SUPPORT);
    if (category !== MotionCategory.WALKING) return choose(WalkingMotion.TURN);
    if (clear(rearChest) && clear(rearFeet)) {
        const upper = collisions.probeColumn(behind, chestY, CollisionProbe.BLOCKING_OBJECT);
        const lower = collisions.probeColumn(behind, chestY + 8, CollisionProbe.BLOCKING_OBJECT);
        if (upper.status !== ProbeStatus.FULL && lower.status !== ProbeStatus.FULL)
            return choose(WalkingMotion.TURN);
    }
    return choose(WalkingMotion.WALK);
}
