import { ConstructionSlope } from "../physics/building.mjs";
import { DiggingSlope } from "../physics/digging.mjs";
import { chooseWalkingMotion } from "../physics/walking.mjs";
import {
    LemmingCommand as Command,
    LemmingPose as Pose,
    LemmingState as State,
} from "../lemming-states.mjs";

const constructionRecovery = new Map([
    [ConstructionSlope.UPWARD, Pose.BUILD_STEP_UP],
    [ConstructionSlope.LEVEL, Pose.BUILD_STEP_LEVEL],
    [ConstructionSlope.DOWNWARD, Pose.BUILD_STEP_DOWN],
    [ConstructionSlope.VERTICAL, Pose.BUILD_VERTICAL_RECOVERY],
]);
const diggingRecovery = new Map([
    [DiggingSlope.VERTICAL, [Pose.DIG_VERTICAL_RECOVERY]],
    [DiggingSlope.UPWARD, [Pose.DIG_UP_RECOVERY]],
    [DiggingSlope.LEVEL, [Pose.DIG_LEVEL_RECOVERY]],
    [DiggingSlope.DOWNWARD, [Pose.DIG_DOWN_RECOVERY, Pose.DIG_DOWN_LEVEL_RECOVERY]],
]);

/** Overlay 2:dbae. TURN has its own interruption boundaries, distinct from USE and DROP. */
export function processTurnCommand(lemming) {
    if (lemming.command !== Command.TURN) return;
    if (lemming.state === State.CONSTRUCTING) {
        if (lemming.motion.pose === constructionRecovery.get(lemming.constructionSlope))
            lemming.state = State.WALKING;
    } else if (lemming.state === State.DIGGING) {
        if (diggingRecovery.get(lemming.diggingSlope)?.includes(lemming.motion.pose)) {
            if (lemming.diggingSlope !== DiggingSlope.VERTICAL) {
                lemming.motion.y += 4;
                lemming.motion.pose = Pose.REST;
            }
            lemming.state = State.WALKING;
        }
    } else if (lemming.state !== State.FALLING && lemming.state !== State.IN_WATER)
        lemming.state = State.WALKING;
    if (lemming.state === State.WALKING && lemming.motion.pose === Pose.DIG_LEVEL_RECOVERY) {
        lemming.motion.y += 4;
        lemming.motion.pose = Pose.REST;
    }
}

/** Resolve the requested turn after ordinary support checks have had a chance to start a fall. */
export function turnMotionRequest(lemming, next, world) {
    if (lemming.command !== Command.TURN || lemming.state !== State.WALKING) return next;
    const previous = lemming.motion.pose;
    if (next === Pose.STEP_DOWN) return next;
    lemming.command = null;
    if (previous === Pose.BLOCK) return Pose.RELEASE_BLOCK;
    if (previous === Pose.BLOCK_TURN) return Pose.RELEASE_BLOCK_TURN;
    if (previous === Pose.TOOL_REST) return Pose.RESUME_WALK;
    if ([Pose.BUILD_STEP_UP, Pose.BUILD_STEP_LEVEL, Pose.BUILD_STEP_DOWN].includes(previous))
        return Pose.LAND_RECOVERY;
    if (previous === Pose.BUILD_VERTICAL_RECOVERY) return Pose.RESUME_WALK;
    if (previous === Pose.WALK) {
        const decision = chooseWalkingMotion(lemming, world.collisions, world.objectContacts);
        lemming.state = decision.state;
        lemming.fall.active = decision.falling;
        lemming.fall.probeDepth = decision.depth;
        if (decision.supportContact) world.contactSupport(lemming.origin.x, lemming.origin.y + 2);
    }
    lemming.motion.pose = Pose.TURN_COMMAND;
    return Pose.TURN;
}
