import { queueHypnosisEffect } from "./creature-reactions.mjs";
import { diggingMotionOffsets } from "../assets/digging-clips.mjs";
import { ActorSound } from "../audio/cues.mjs";
import { CollisionProbe } from "../collision.mjs";
import { canDig, diggingDepth, DiggingSlope } from "../physics/digging.mjs";
import { checkActionColumn, ActionColumnRule as Rule } from "../physics/action-columns.mjs";
import { FATAL_FALL_COUNTER } from "../physics/falling.mjs";
import { restingStep } from "../physics/resting.mjs";
import { chooseWalkingMotion } from "../physics/walking.mjs";
import { LemmingPose as Pose, LemmingState as State, MotionCategory } from "../lemming-states.mjs";

const recoveries = new Set([
    Pose.DIG_VERTICAL_RECOVERY,
    Pose.DIG_LEVEL_RECOVERY,
    Pose.DIG_UP_RECOVERY,
    Pose.DIG_DOWN_RECOVERY,
    Pose.DIG_DOWN_LEVEL_RECOVERY,
]);
const consumptions = new Set(recoveries);
const verticalMotions = new Set([Pose.DIG_VERTICAL, Pose.DIG_VERTICAL_RECOVERY, Pose.JUMP_FALL]);
const upwardMotions = new Set([Pose.DIG_UP, Pose.DIG_UP_RECOVERY, Pose.DIG_UP_DROP]);
const levelMotions = new Set([Pose.DIG_LEVEL, Pose.DIG_LEVEL_RECOVERY, Pose.DIG_LEVEL_DROP]);
const downwardMotions = new Set([
    Pose.DIG_DOWN,
    Pose.DIG_DOWN_RECOVERY,
    Pose.DIG_DOWN_LEVEL,
    Pose.DIG_DOWN_LEVEL_RECOVERY,
]);

function turn(lemming) {
    lemming.direction = -lemming.direction;
    lemming.previousPickup = null;
}

/** Original digging decisions and transitions. False resumes ordinary actor processing now. */
export function advanceDigging(lemming, world, motions) {
    const previous = lemming.motion.pose;
    const map = world.collisions;
    const test = (dy, count, rule) => {
        const result = checkActionColumn(lemming, map, 0, dy, count, rule);
        if (result.fallCounter !== undefined) lemming.fall.counter = result.fallCounter;
        return result.allowed;
    };
    const gap = (options) => (lemming.fall.probeDepth = diggingDepth(lemming, map, options));
    let pose;
    let repeatsCurrent = false;
    if (lemming.state === State.DIG_FALLING) {
        if (test(20, 1, Rule.SOLID_OR_WATER)) {
            lemming.state = State.DIG_RECOVERY;
            pose = Pose.DIG_VERTICAL_RECOVERY;
        } else {
            gap();
            pose = Pose.JUMP_FALL;
        }
    } else if (lemming.state === State.DIG_RECOVERY) {
        if (recoveries.has(previous)) pose = previous;
        else if (previous === Pose.DIG_LEVEL) pose = Pose.DIG_LEVEL_RECOVERY;
        else if (previous === Pose.DIG_UP) {
            pose = Pose.DIG_UP_RECOVERY;
            lemming.fall.probeDepth = 0;
        } else if (previous === Pose.PREPARE_DIG) {
            lemming.state = State.WALKING;
            lemming.startGroundMotion(Pose.REST, motions, world);
            return true;
        } else {
            pose = previous;
            repeatsCurrent = true;
        }
    } else {
        const slope = lemming.diggingSlope;
        if (!lemming.carriedTool) {
            lemming.state = State.DIG_RECOVERY;
            if (slope !== DiggingSlope.DOWNWARD) turn(lemming);
            return advanceDigging(lemming, world, motions);
        }
        if (slope === DiggingSlope.LEVEL) {
            pose = Pose.DIG_LEVEL;
            if (!canDig(lemming, map, slope)) lemming.state = State.DIG_RECOVERY;
            const support = map.probeColumn(
                lemming.origin.x,
                lemming.origin.y + 2,
                CollisionProbe.SUPPORT_CONTACT,
            );
            if (support.occupancy & 8) world.contactSupport(lemming.origin.x, lemming.origin.y + 2);
            const supported = test(20, 1, Rule.SOLID_OR_WATER);
            if (supported) lemming.fall.probeDepth = 0;
            else gap();
            if (previous === Pose.DIG_LEVEL_RECOVERY && !supported) {
                lemming.state = State.DIG_FALLING;
                pose = Pose.DIG_LEVEL_DROP;
            }
        } else if (slope === DiggingSlope.VERTICAL) {
            pose = Pose.DIG_VERTICAL;
            for (const count of [4, 3, 2, 1]) {
                if (
                    test(
                        previous === Pose.RESUME_DIG ? 16 : 20,
                        count,
                        count === 1 ? Rule.DIGGABLE : Rule.SOLID,
                    )
                ) {
                    lemming.fall.probeDepth = count;
                    break;
                }
                if (count === 1) {
                    lemming.state = State.DIG_RECOVERY;
                    if (gap()) {
                        lemming.state = State.DIG_FALLING;
                        pose = Pose.JUMP_FALL;
                    }
                }
            }
        } else if (slope === DiggingSlope.UPWARD) {
            pose = Pose.DIG_UP;
            if (!canDig(lemming, map, slope) && !test(-4, 2, Rule.DIGGABLE))
                lemming.state = State.DIG_RECOVERY;
            if (previous === Pose.DIG_UP) {
                if (test(16, 1, Rule.SOLID_OR_WATER)) lemming.fall.probeDepth = 0;
                else if (test(18, 1, Rule.EMPTY)) {
                    gap({ offset: 2 });
                    lemming.state = State.DIG_FALLING;
                    pose = Pose.DIG_UP_DROP;
                } else {
                    lemming.motion.originY += 2;
                    lemming.fall.probeDepth = 0;
                    lemming.state = State.DIG_RECOVERY;
                }
            }
        } else if (slope === DiggingSlope.DOWNWARD) {
            pose = Pose.DIG_DOWN;
            const allowed = canDig(lemming, map, slope);
            if (!allowed || previous === Pose.DIG_DOWN) {
                if (gap()) {
                    lemming.state = State.DIG_FALLING;
                    if (previous === Pose.DIG_DOWN) pose = Pose.JUMP_FALL;
                    else if (previous === Pose.DIG_DOWN_LEVEL) pose = Pose.DIG_LEVEL_DROP;
                } else if (previous === Pose.DIG_DOWN_LEVEL_RECOVERY) {
                    if (!gap({ solid: true })) {
                        lemming.state = State.DIG_RECOVERY;
                        turn(lemming);
                    }
                } else if (previous === Pose.DIG_DOWN_RECOVERY) {
                    lemming.state = State.DIG_RECOVERY;
                    turn(lemming);
                }
            } else lemming.fall.probeDepth = previous === Pose.DIG_DOWN_LEVEL_RECOVERY ? 4 : 0;
        }
    }
    // Each completed stroke returns through its own original recovery before walking resumes.
    if (lemming.state === State.DIG_RECOVERY && recoveries.has(previous)) {
        lemming.state = State.WALKING;
        lemming.motion.pose = Pose.REST;
        if (previous === Pose.DIG_VERTICAL_RECOVERY)
            lemming.motion.category = MotionCategory.RESTING;
        lemming.motion.y += 4;
        if (previous === Pose.DIG_VERTICAL_RECOVERY)
            lemming.fall.probeDepth = restingStep(lemming, map).probeDepth;
        else {
            const decision = chooseWalkingMotion(lemming, map, world.objectContacts);
            lemming.state = decision.state;
            lemming.fall.active = decision.falling;
            lemming.fall.probeDepth = decision.depth;
            if (decision.supportContact)
                world.contactSupport(lemming.origin.x, lemming.origin.y + 2);
        }
        return false;
    }
    if (
        lemming.state === State.DIG_RECOVERY &&
        previous === Pose.JUMP_FALL &&
        lemming.fall.counter >= FATAL_FALL_COUNTER
    ) {
        lemming.state = State.FALLING;
        lemming.fall.active = true;
        lemming.motion.category = MotionCategory.RESTING;
        lemming.motion.y += 4;
        return false;
    }
    if (repeatsCurrent) {
        startDigMotion(lemming, previous, motions, world);
        return true;
    }
    if (previous === Pose.RESUME_DIG) {
        lemming.motion.y -= 4;
        pose = Pose.PREPARE_DIG;
    } else if (verticalMotions.has(pose)) {
        if (previous === Pose.PREPARE_DIG) pose = Pose.DIG_VERTICAL;
        else if (previous === Pose.DIG_VERTICAL)
            pose =
                lemming.state === State.DIG_FALLING ? Pose.JUMP_FALL : Pose.DIG_VERTICAL_RECOVERY;
        else if (previous === Pose.DIG_VERTICAL_RECOVERY && lemming.state !== State.DIG_FALLING)
            pose = Pose.DIG_VERTICAL;
    } else if (upwardMotions.has(pose)) {
        if (previous === Pose.PREPARE_DIG) pose = Pose.DIG_UP;
        else if (previous === Pose.DIG_UP)
            pose = lemming.fall.probeDepth ? Pose.DIG_UP_DROP : Pose.DIG_UP_RECOVERY;
        else if (previous === Pose.DIG_UP_RECOVERY) pose = Pose.DIG_UP;
    } else if (levelMotions.has(pose)) {
        if (previous === Pose.PREPARE_DIG) pose = Pose.DIG_LEVEL;
        else if (previous === Pose.DIG_LEVEL) {
            pose = lemming.fall.probeDepth ? Pose.DIG_LEVEL_DROP : Pose.DIG_LEVEL_RECOVERY;
            if (lemming.fall.probeDepth) lemming.state = State.DIG_FALLING;
        } else if (previous === Pose.DIG_LEVEL_RECOVERY) pose = Pose.DIG_LEVEL;
    } else if (downwardMotions.has(pose)) {
        if (previous === Pose.PREPARE_DIG) lemming.fall.probeDepth = 4;
        else if (previous === Pose.DIG_DOWN)
            pose = lemming.fall.probeDepth ? Pose.JUMP_FALL : Pose.DIG_DOWN_RECOVERY;
        else if (previous === Pose.DIG_DOWN_RECOVERY) pose = Pose.DIG_DOWN_LEVEL;
        else if (previous === Pose.DIG_DOWN_LEVEL)
            pose = lemming.fall.probeDepth ? Pose.DIG_LEVEL_DROP : Pose.DIG_DOWN_LEVEL_RECOVERY;
    }
    startDigMotion(lemming, pose, motions, world);
    return true;
}

export function startDigMotion(lemming, pose, motions, world) {
    lemming.motion.pose = pose;
    queueHypnosisEffect(lemming, world, motions);
    lemming.nextPose = Pose.NONE;
    for (const offset of diggingMotionOffsets(pose, lemming.direction, lemming.fall.probeDepth))
        lemming.motion.append(motions.clip(offset));
    if (pose === Pose.DIG_VERTICAL || pose === Pose.DIG_DOWN || pose === Pose.DIG_UP)
        lemming.motion.category = MotionCategory.RESTING;
    if (consumptions.has(pose)) lemming.consumeTool();
    if (pose === Pose.DIG_VERTICAL_RECOVERY || pose === Pose.DIG_DOWN_RECOVERY)
        lemming.fall.counter = 0;
    if (pose === Pose.JUMP_FALL) lemming.fall.counter += lemming.fall.probeDepth === 1 ? 1 : 2;
    if (pose === Pose.DIG_SPLAT) {
        lemming.state = State.DYING;
        world.playEffect(ActorSound.DEATH);
    }
}

/** Original excavation strokes erase their chosen 8x2 regions before advancing the actor frame. */
export function diggingFrameEvents(lemming, world) {
    const { pose, remaining, x, y } = lemming.motion;
    const depth = lemming.fall.probeDepth;
    const clear = (x, y, count) => world.regionUpdates.clearTerrainColumn(x, y, count);
    if (pose === Pose.DIG_VERTICAL && remaining === 1) clear(x + 8, y + 20, depth);
    else if (pose === Pose.DIG_DOWN && remaining === 1) clear(x + 8, y + 12, depth + 4);
    else if (pose === Pose.DIG_LEVEL || pose === Pose.DIG_DOWN_LEVEL) {
        if (remaining === 2) clear(x + (lemming.direction > 0 ? 16 : 0), y + 4, 6);
        else if (remaining === 1) clear(x + 8, y + 16, 2);
    } else if (pose === Pose.DIG_UP) {
        if (remaining === 3) clear(x + 8, y, 10);
        else if (remaining === 1) clear(x + (lemming.direction > 0 ? 16 : 0), y, 8);
    }
}
