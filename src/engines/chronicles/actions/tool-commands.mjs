import { ConstructionSlope } from "../physics/building.mjs";
import { DiggingSlope } from "../physics/digging.mjs";
import { chooseWalkingMotion } from "../physics/walking.mjs";
import { ToolDirection } from "../tool-selection.mjs";
import { ToolKind } from "../tools.mjs";
import {
    LemmingCommand as Command,
    LemmingPose as Pose,
    LemmingState as State,
    MotionCategory,
    WalkingMotion,
} from "../lemming-states.mjs";

const constructionCommands = new Map([
    [ToolDirection.UP, Command.BUILD_VERTICAL],
    [ToolDirection.UP_RIGHT, Command.BUILD_UPWARD],
    [ToolDirection.RIGHT, Command.BUILD_LEVEL],
    [ToolDirection.DOWN_RIGHT, Command.BUILD_DOWNWARD],
    [ToolDirection.DOWN_LEFT, Command.BUILD_DOWNWARD],
    [ToolDirection.LEFT, Command.BUILD_LEVEL],
    [ToolDirection.UP_LEFT, Command.BUILD_UPWARD],
]);
const slopes = new Map([
    [Command.BUILD_UPWARD, ConstructionSlope.UPWARD],
    [Command.BUILD_LEVEL, ConstructionSlope.LEVEL],
    [Command.BUILD_DOWNWARD, ConstructionSlope.DOWNWARD],
]);
const diggingCommands = new Map([
    [ToolDirection.DOWN, Command.DIG_VERTICAL],
    [ToolDirection.UP_RIGHT, Command.DIG_UPWARD],
    [ToolDirection.UP_LEFT, Command.DIG_UPWARD],
    [ToolDirection.RIGHT, Command.DIG_LEVEL],
    [ToolDirection.LEFT, Command.DIG_LEVEL],
    [ToolDirection.DOWN_RIGHT, Command.DIG_DOWNWARD],
    [ToolDirection.DOWN_LEFT, Command.DIG_DOWNWARD],
]);
const diggingSlopes = new Map([
    [Command.DIG_VERTICAL, DiggingSlope.VERTICAL],
    [Command.DIG_UPWARD, DiggingSlope.UPWARD],
    [Command.DIG_LEVEL, DiggingSlope.LEVEL],
    [Command.DIG_DOWNWARD, DiggingSlope.DOWNWARD],
]);
const interruptDiggingAt = new Map([
    [DiggingSlope.VERTICAL, Pose.DIG_VERTICAL_RECOVERY],
    [DiggingSlope.UPWARD, Pose.DIG_UP_RECOVERY],
    [DiggingSlope.LEVEL, Pose.DIG_LEVEL_RECOVERY],
    [DiggingSlope.DOWNWARD, Pose.DIG_DOWN_LEVEL_RECOVERY],
]);
const interruptAt = new Map([
    [ConstructionSlope.UPWARD, Pose.BUILD_STEP_UP],
    [ConstructionSlope.LEVEL, Pose.BUILD_STEP_LEVEL],
    [ConstructionSlope.DOWNWARD, Pose.BUILD_STEP_DOWN],
    [ConstructionSlope.VERTICAL, Pose.BUILD_VERTICAL_RECOVERY],
]);

function walkingDecision(lemming, world) {
    const decision = chooseWalkingMotion(lemming, world.collisions, world.objectContacts);
    lemming.state = decision.state;
    lemming.fall.active = decision.falling;
    lemming.fall.probeDepth = decision.depth;
    if (decision.supportContact) world.contactSupport(lemming.origin.x, lemming.origin.y + 2);
    return decision;
}

/** Original USE and direction commands, before ordinary motion decisions. */
export function processToolCommands(lemming, world) {
    const selection = world.toolSelection;
    if (lemming.command === Command.USE_TOOL) {
        if (!lemming.carriedTool) {
            lemming.command = null;
            if (selection) selection.pendingActor = null;
            return null;
        }
        if (
            !lemming.fall.active &&
            (lemming.state === State.BLOCKING || lemming.state === State.FALLING)
        )
            lemming.state = State.WALKING;
        if (lemming.state === State.CONSTRUCTING) {
            if (lemming.motion.pose === interruptAt.get(lemming.constructionSlope))
                lemming.state = State.WALKING;
        }
        if (
            lemming.state === State.DIGGING &&
            lemming.motion.pose === interruptDiggingAt.get(lemming.diggingSlope)
        ) {
            lemming.motion.y += 4;
            lemming.motion.pose = Pose.REST;
            lemming.state = State.WALKING;
        }
        if (lemming.state === State.CLIMBING && lemming.motion.pose === Pose.CLIMB_FINISH)
            lemming.state = State.WALKING;
        // Original 751e releases the input interlock as soon as a non-directional tool resolves.
        if (
            selection &&
            (lemming.state === State.WALKING || lemming.state === State.FALLING) &&
            ![ToolKind.BRICK, ToolKind.SPADE].includes(lemming.carriedTool.kind)
        )
            selection.pendingActor = null;
        if ([ToolKind.UMBRELLA, ToolKind.CLOCK, ToolKind.SWIM].includes(lemming.carriedTool.kind)) {
            lemming.command = null;
            return null;
        }
        if (lemming.carriedTool.kind === ToolKind.BOMB) {
            lemming.command = Command.PLANT_BOMB;
        } else if (lemming.carriedTool.kind === ToolKind.GRENADE) {
            lemming.command = Command.THROW_GRENADE;
        } else if (lemming.carriedTool.kind === ToolKind.HADOKEN) {
            if (lemming.state === State.WALKING || lemming.state === State.FALLING)
                lemming.command = Command.HADOKEN;
        } else if (lemming.carriedTool.kind === ToolKind.SHIMMY) {
            if (lemming.state === State.WALKING || lemming.state === State.FALLING)
                lemming.command = Command.SHIMMY;
            return null;
        }
        if (lemming.carriedTool.kind === ToolKind.SUCKER) {
            if (lemming.state === State.WALKING || lemming.state === State.FALLING) {
                lemming.abilities.clinging = true;
                lemming.command = null;
            }
            return null;
        }
        if (
            lemming.command === Command.USE_TOOL &&
            (lemming.state === State.WALKING || lemming.state === State.FALLING)
        ) {
            const { category, pose } = lemming.motion;
            if (
                pose !== Pose.TURN &&
                (category === MotionCategory.TOOL_ACTION || category === MotionCategory.RESTING)
            ) {
                lemming.command =
                    lemming.carriedTool.kind === ToolKind.SPADE
                        ? Command.CHOOSE_DIGGING
                        : Command.CHOOSE_CONSTRUCTION;
                if (category === MotionCategory.TOOL_ACTION) return Pose.PREPARE_TOOL;
                lemming.motion.pose = Pose.PREPARE_TOOL;
                return Pose.TOOL_REST;
            }
            return pose === Pose.TURN ? Pose.TOOL_TURN : Pose.USE_TOOL;
        }
    }
    if (
        lemming.command === Command.JUMP &&
        lemming.motion.category === MotionCategory.TOOL_ACTION
    ) {
        if (lemming.state !== State.FALLING) lemming.state = State.JUMPING;
        lemming.command = null;
    }
    if (lemming.command === Command.THROW_GRENADE) {
        if (lemming.motion.category === MotionCategory.TOOL_ACTION) {
            lemming.command = null;
            return Pose.THROW_GRENADE;
        }
        if (lemming.motion.pose === Pose.REST) lemming.command = null;
    }
    if (lemming.command === Command.HADOKEN) {
        if (lemming.motion.category === MotionCategory.WALKING) {
            lemming.command = null;
            return Pose.HADOKEN;
        }
        if (
            lemming.motion.category === MotionCategory.TOOL_ACTION &&
            lemming.motion.pose !== Pose.WALK
        ) {
            lemming.command = null;
            return Pose.HADOKEN_SETTLED;
        }
    }
    if (
        lemming.command === Command.CHOOSE_CONSTRUCTION ||
        lemming.command === Command.CHOOSE_DIGGING
    ) {
        const digging = lemming.command === Command.CHOOSE_DIGGING;
        if (lemming.motion.pose === Pose.TOOL_REST && !selection.open) {
            selection.apply(lemming);
            walkingDecision(lemming, world);
            if (lemming.state === State.FALLING) return null;
            if (selection.choice === ToolDirection.UP || selection.choice === ToolDirection.DOWN) {
                lemming.motion.category = MotionCategory.RESTING;
                lemming.motion.pose = digging ? Pose.RESUME_DIG : Pose.RESUME_TOOL;
            } else if (digging) lemming.motion.pose = Pose.RESUME_DIG;
            else return Pose.RESUME_TOOL;
        }
        if (lemming.motion.pose === (digging ? Pose.RESUME_DIG : Pose.RESUME_TOOL)) {
            lemming.command =
                (digging ? diggingCommands : constructionCommands).get(selection.choice) ?? null;
            if (digging && !lemming.command && selection.choice !== ToolDirection.UP)
                return Pose.RESUME_DIG;
        } else if (lemming.motion.pose === Pose.PREPARE_TOOL) return Pose.TOOL_REST;
        else if (lemming.motion.pose === Pose.TOOL_REST) return Pose.TOOL_REST;
    }
    if (diggingSlopes.has(lemming.command) && lemming.motion.category === MotionCategory.RESTING) {
        lemming.diggingSlope = diggingSlopes.get(lemming.command);
        lemming.state = State.DIGGING;
        if (lemming.diggingSlope !== DiggingSlope.DOWNWARD) lemming.motion.phase = true;
        lemming.command = null;
    }
    if (lemming.command === Command.BUILD_VERTICAL) {
        lemming.command = null;
        lemming.state = State.CONSTRUCTING;
        lemming.constructionSlope = ConstructionSlope.VERTICAL;
    } else if (
        slopes.has(lemming.command) &&
        lemming.motion.category === MotionCategory.TOOL_ACTION
    ) {
        if (
            lemming.state !== State.WALKING ||
            (walkingDecision(lemming, world).motion === WalkingMotion.WALK && !lemming.fall.active)
        ) {
            lemming.constructionSlope = slopes.get(lemming.command);
            lemming.state = State.CONSTRUCTING;
            lemming.command = null;
        }
    }
    return null;
}
