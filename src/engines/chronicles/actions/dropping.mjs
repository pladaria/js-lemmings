import { ConstructionSlope } from "../physics/building.mjs";
import { chooseWalkingMotion } from "../physics/walking.mjs";
import {
    LemmingCommand as Command,
    LemmingPose as Pose,
    LemmingState as State,
    MotionCategory,
    WalkingMotion,
} from "../lemming-states.mjs";

const constructionSteps = new Set([
    Pose.BUILD_STEP_UP,
    Pose.BUILD_STEP_LEVEL,
    Pose.BUILD_STEP_DOWN,
]);
// Original secondary motion records indexed by the carried tool kind, right/left.
const releaseEffects = [
    [0x54d6, 0x5544],
    [0x55b2, 0x5620],
    [0x568e, 0x56fc],
    [0x576a, 0x57d8],
    [0x5846, 0x58b4],
    [0x5922, 0x5990],
    [0x59fe, 0x5a6c],
    [0x5ada, 0x5b48],
    [0x5bb6, 0x5c24],
    [0x5c92, 0x5d00],
];

/** DROP waits for settled feet, with its own construction interruption rules. */
export function processDropCommand(lemming, world) {
    const planting = lemming.command === Command.PLANT_BOMB;
    if (lemming.command !== Command.DROP_TOOL && !planting) return null;
    const { pose, category } = lemming.motion;
    if (category !== MotionCategory.TOOL_ACTION && category !== MotionCategory.RESTING) return null;
    if (planting) {
        if ([Pose.BEGIN_FALL, Pose.FALL, Pose.LAST_FALL].includes(pose)) {
            lemming.command = null;
            return null;
        }
        lemming.state = State.PLANTING_BOMB;
    }
    if (
        lemming.state === State.PLANTING_BOMB ||
        lemming.state === State.WALKING ||
        (lemming.state === State.CONSTRUCTING &&
            lemming.constructionSlope === ConstructionSlope.UPWARD &&
            constructionSteps.has(pose))
    )
        lemming.state = State.FALLING;
    if (lemming.state !== State.FALLING || lemming.fall.active) {
        lemming.command = null;
        return null;
    }
    lemming.command = null;
    lemming.state = State.WALKING;
    if (!lemming.carriedTool) return null;
    const decision = chooseWalkingMotion(lemming, world.collisions, world.objectContacts);
    lemming.state = decision.state;
    lemming.fall.active = decision.falling;
    lemming.fall.probeDepth = decision.depth;
    if (decision.supportContact) world.contactSupport(lemming.origin.x, lemming.origin.y + 2);
    if (planting) lemming.state = State.PLANTING_BOMB;
    const here =
        decision.motion === WalkingMotion.TURN || decision.motion === WalkingMotion.STEP_UP;
    if (here && category === MotionCategory.TOOL_ACTION) lemming.motion.x -= lemming.direction * 2;
    return here ? Pose.DROP_HERE : Pose.DROP_AHEAD;
}

/** The tool leaves the actor before advancing the original release frame. */
export function droppingFrameEvents(lemming, world, motions) {
    const { pose, remaining } = lemming.motion;
    const planting = lemming.state === State.PLANTING_BOMB;
    if (pose === Pose.DROP_AHEAD && remaining === 9 && lemming.carriedTool) {
        const offset = planting
            ? lemming.direction > 0
                ? 0x5d37
                : 0x5d6e
            : releaseEffects[lemming.carriedTool.kind - 1][lemming.direction > 0 ? 0 : 1];
        world.addMotionEffect(
            lemming.origin.x + lemming.direction * 8,
            lemming.origin.y - 8,
            motions.effectClip(offset),
        );
    }
    if (
        (pose === Pose.DROP_HERE && remaining === 6) ||
        (pose === Pose.DROP_AHEAD && remaining === 4)
    ) {
        if (planting) {
            world.plantBomb(
                lemming.origin.x + (pose === Pose.DROP_AHEAD ? lemming.direction * 8 : 0),
                lemming.origin.y - 6,
            );
            lemming.consumeTool();
            lemming.state = State.WALKING;
            return;
        }
        lemming.previousPickup = lemming.carriedTool;
        world.inventory.drop(
            lemming,
            lemming.origin.x + (pose === Pose.DROP_AHEAD ? lemming.direction * 8 : 0),
            lemming.origin.y - 6,
        );
        lemming.fall.active = false;
        lemming.abilities.umbrella = false;
        lemming.abilities.clinging = false;
        lemming.water.onSurface = false;
    }
}
