import { queueHypnosisEffect } from "./creature-reactions.mjs";
import { groundMotionOffset } from "../assets/motion-clips.mjs";
import { canBuild, ConstructionSlope } from "../physics/building.mjs";
import { chooseWalkingMotion } from "../physics/walking.mjs";
import { LemmingPose as Pose, LemmingState as State, MotionCategory } from "../lemming-states.mjs";

const steps = new Map([
    [ConstructionSlope.UPWARD, Pose.BUILD_STEP_UP],
    [ConstructionSlope.LEVEL, Pose.BUILD_STEP_LEVEL],
    [ConstructionSlope.DOWNWARD, Pose.BUILD_STEP_DOWN],
]);
const brickSteps = new Set(steps.values());
// Original secondary LEMDATA3 clips and placement frames differ for each slope.
const brickActions = new Map([
    [ConstructionSlope.UPWARD, { frame: 5, y: -2, effects: [0x1ece, 0x1f05] }],
    [ConstructionSlope.LEVEL, { frame: 4, y: 2, effects: [0x1f3c, 0x1f7b] }],
    [ConstructionSlope.DOWNWARD, { frame: 2, y: 6, effects: [0x1fba, 0x2009] }],
]);
const VERTICAL_BRICK_EFFECT = 0x2058;

/** Original continuing construction at 4c15..4dda, transition 5022 and motion cases 6357/641a. */
export function advanceConstruction(lemming, world, motions) {
    const previous = lemming.motion.pose;
    const vertical = lemming.constructionSlope === ConstructionSlope.VERTICAL;
    let pose;
    if (vertical) {
        if (!lemming.carriedTool) {
            lemming.state = State.WALKING;
            if (previous === Pose.BUILD_VERTICAL_RECOVERY) {
                const decision = chooseWalkingMotion(
                    lemming,
                    world.collisions,
                    world.objectContacts,
                );
                lemming.state = decision.state;
                lemming.fall.active = decision.falling;
                lemming.fall.probeDepth = decision.depth;
                if (decision.supportContact)
                    world.contactSupport(lemming.origin.x, lemming.origin.y + 2);
                if (lemming.state === State.FALLING) return false;
                lemming.startGroundMotion(Pose.BUILD_CANCEL, motions, world);
                return true;
            }
            lemming.direction = -lemming.direction;
            lemming.previousPickup = null;
            return false;
        }
        pose =
            previous === Pose.BUILD_VERTICAL ? Pose.BUILD_VERTICAL_RECOVERY : Pose.BUILD_VERTICAL;
        if (previous === Pose.BUILD_VERTICAL) {
            const clearance = canBuild(lemming, world.collisions, lemming.constructionSlope);
            if (!clearance.allowed) lemming.state = State.WALKING;
        }
    } else {
        // The placement recovery has no clearance probe, even if the surrounding terrain changed.
        if (previous !== Pose.AFTER_BRICK) {
            const clearance = canBuild(lemming, world.collisions, lemming.constructionSlope);
            if (clearance.fallCounter !== undefined) lemming.fall.counter = clearance.fallCounter;
            if (!clearance.allowed) {
                lemming.state = State.WALKING;
                lemming.motion.pose = Pose.WALK_TRANSITION;
                const decision = chooseWalkingMotion(
                    lemming,
                    world.collisions,
                    world.objectContacts,
                );
                lemming.state = decision.state;
                lemming.fall.active = decision.falling;
                lemming.fall.probeDepth = decision.depth;
                if (decision.supportContact)
                    world.contactSupport(lemming.origin.x, lemming.origin.y + 2);
                return false;
            }
        }
        if (previous === Pose.PLACE_BRICK) pose = Pose.AFTER_BRICK;
        else if (previous === Pose.AFTER_BRICK) pose = steps.get(lemming.constructionSlope);
        else if (brickSteps.has(previous)) {
            if (lemming.carriedTool) pose = Pose.PLACE_BRICK;
            else {
                const decision = chooseWalkingMotion(
                    lemming,
                    world.collisions,
                    world.objectContacts,
                );
                lemming.state = decision.state;
                lemming.fall.active = decision.falling;
                lemming.fall.probeDepth = decision.depth;
                if (decision.supportContact)
                    world.contactSupport(lemming.origin.x, lemming.origin.y + 2);
                if (lemming.state === State.FALLING) return false;
                pose = Pose.BUILD_FINISH;
            }
        } else if (previous === Pose.BUILD_FINISH) {
            lemming.state = State.WALKING;
            lemming.startGroundMotion(Pose.RESUME_WALK, motions, world);
            return true;
        } else if (lemming.motion.category === MotionCategory.TOOL_ACTION) pose = Pose.PLACE_BRICK;
        else throw new Error(`Chronicles construction entry is not implemented: ${previous}`);
    }
    lemming.motion.pose = pose;
    queueHypnosisEffect(lemming, world, motions);
    lemming.nextPose = Pose.NONE;
    lemming.motion.append(
        motions.clip(groundMotionOffset(pose, lemming.direction, lemming.motion.phase)),
        { reuse: pose === previous },
    );
    if (pose === Pose.PLACE_BRICK || pose === Pose.BUILD_VERTICAL_RECOVERY) lemming.consumeTool();
    return true;
}

/** Overlay 2:7c0b places bricks and starts the original secondary clips at their exact frames. */
export function constructionFrameEvents(lemming, world, motions) {
    const { pose, remaining } = lemming.motion;
    if (pose === Pose.BUILD_VERTICAL) {
        if (remaining === 6)
            world.regionUpdates.addBrick(lemming.origin.x, lemming.origin.y - 2, world.brickBlocks);
        else if (remaining === 0)
            world.addMotionEffect(
                lemming.motion.x,
                lemming.motion.y,
                motions.effectClip(VERTICAL_BRICK_EFFECT),
            );
    } else if (pose === Pose.PLACE_BRICK && lemming.state === State.CONSTRUCTING) {
        const action = brickActions.get(lemming.constructionSlope);
        if (!action) throw new Error("Invalid Chronicles brick placement slope");
        if (remaining === 2)
            world.addMotionEffect(
                lemming.motion.x,
                lemming.motion.y,
                motions.effectClip(action.effects[lemming.direction > 0 ? 0 : 1]),
            );
        if (remaining === action.frame)
            world.regionUpdates.addBrick(
                lemming.origin.x + lemming.direction * 8,
                lemming.origin.y + action.y,
                world.brickBlocks,
            );
    }
}
