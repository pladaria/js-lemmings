import { CreatureSound } from "../audio/cues.mjs";
import { CollisionField } from "../collision.mjs";
import { CreaturePose as Pose } from "../creature-states.mjs";
import { LemmingPose as ActorPose } from "../lemming-states.mjs";
import {
    probeCreatureColumn,
    creatureSupportDepth,
    creatureCellMatches,
} from "../physics/creature-probes.mjs";
import { findCreatureTarget } from "./targeting.mjs";

const word = (value) => (value << 16) >> 16;
const unsigned = (value) => value & 65535;
const rightPatrol = new Set([
    Pose.SHADOW_RIGHT,
    Pose.SHADOW_TURN_RIGHT,
    Pose.SHADOW_ASCEND_FINISH_RIGHT,
    Pose.SHADOW_LAND_RIGHT,
    Pose.SHADOW_CAPTURE_RIGHT,
    Pose.SHADOW_NUDGE_RIGHT,
]);
const leftPatrol = new Set([
    Pose.SHADOW_LEFT,
    Pose.SHADOW_TURN_LEFT,
    Pose.SHADOW_ASCEND_FINISH_LEFT,
    Pose.SHADOW_LAND_LEFT,
    Pose.SHADOW_CAPTURE_LEFT,
    Pose.SHADOW_NUDGE_LEFT,
]);
const rightDescent = new Set([
    Pose.SHADOW_DESCEND_RIGHT,
    Pose.SHADOW_FALL_RIGHT,
    Pose.SHADOW_FALL_LAST_RIGHT,
]);
const leftDescent = new Set([
    Pose.SHADOW_DESCEND_LEFT,
    Pose.SHADOW_FALL_LEFT,
    Pose.SHADOW_FALL_LAST_LEFT,
]);

function support(creature, collisions, column, row) {
    return (
        creatureCellMatches(creature, collisions, column, row, CollisionField.SOLID) ||
        creatureCellMatches(creature, collisions, column + 1, row, CollisionField.SOLID)
    );
}

function descend(creature, collisions, right, checkCurrent) {
    const column = right ? 0 : 2;
    if (checkCurrent && support(creature, collisions, column, 1)) return false;
    creature.pose = support(creature, collisions, column, 2)
        ? right
            ? Pose.SHADOW_LAND_RIGHT
            : Pose.SHADOW_LAND_LEFT
        : support(creature, collisions, column, 3)
          ? right
              ? Pose.SHADOW_FALL_LAST_RIGHT
              : Pose.SHADOW_FALL_LAST_LEFT
          : right
            ? Pose.SHADOW_FALL_RIGHT
            : Pose.SHADOW_FALL_LEFT;
    return true;
}

function turn(creature, right) {
    creature.pose = right ? Pose.SHADOW_TURN_LEFT : Pose.SHADOW_TURN_RIGHT;
    creature.direction = -creature.direction;
}

function targetDistance(creature, actor, right) {
    return Math.abs(
        word(creature.origin.x + (right ? 0 : 16) - actor.origin.x + (actor.direction > 0 ? 8 : 0)),
    );
}

function seek(creature, world, right) {
    const forward = findCreatureTarget(creature, world, right ? 8 : 16, -14, right ? 20 : -20, 2);
    const backward = findCreatureTarget(creature, world, 16, -14, right ? -10 : 10, 2);
    if (
        (!forward && backward) ||
        (forward &&
            backward &&
            forward !== backward &&
            targetDistance(creature, backward, right) < targetDistance(creature, forward, right))
    ) {
        turn(creature, right);
        return true;
    }
    if (!forward) return false;
    creature.target = forward;
    const { x, y } = creature.origin;
    const targetX = forward.motion.x;
    const inReach = right
        ? unsigned(x) >= unsigned(targetX - 20) && unsigned(x) <= unsigned(targetX - 8)
        : x >= targetX - 8 && x <= targetX + 4;
    if (inReach) {
        if (unsigned(forward.origin.y) <= unsigned(y + 8)) {
            creature.pose = right ? Pose.SHADOW_CAPTURE_RIGHT : Pose.SHADOW_CAPTURE_LEFT;
            forward.motion.originX = word(x + (right ? 20 : 5));
            forward.motion.originY = y;
            forward.motion.pendingX = forward.motion.pendingY = 0;
            forward.motion.remaining = 0;
            // The original renderer now reads frame zero of the interrupted queue.
            forward.frame = forward.motion.frames?.[0] ?? forward.frame;
            forward.motion.phase = right;
            forward.nextPose = ActorPose.CAPTURED;
            if ([ActorPose.BLOCK, ActorPose.BLOCK_TURN].includes(forward.motion.pose))
                world.regionUpdates.setBlockerArea(forward.motion.x, forward.motion.y, false);
            world.playEffect(CreatureSound.SHADOW_CAPTURE);
            return true;
        }
    } else if (
        forward.direction === (right ? 1 : -1) &&
        ![ActorPose.BLOCK, ActorPose.TOOL_REST].includes(forward.motion.pose) &&
        (right ? x > targetX - 12 && x < targetX + 16 : x > targetX - 32 && x < targetX - 4)
    ) {
        creature.pose = right ? Pose.SHADOW_NUDGE_RIGHT : Pose.SHADOW_NUDGE_LEFT;
        return true;
    }
    return false;
}

function patrol(creature, world, right) {
    const { collisions } = world;
    if (descend(creature, collisions, right, true)) return;
    for (const column of right ? [0, 1] : [2, 3])
        if (creatureCellMatches(creature, collisions, column, 1, CollisionField.CRUMBLING))
            world.contactSupport(creature.origin.x + column * 8, creature.origin.y + 2);
    if (seek(creature, world, right)) return;
    const depth = (column) =>
        creatureSupportDepth(creature, collisions, column, -7, 8, -1, CollisionField.SOLID);
    const first = depth(right ? 1 : 2);
    const second = depth(right ? 2 : 1);
    if (Math.max(first, second) < 0) {
        creature.pose = right ? Pose.SHADOW_DESCEND_RIGHT : Pose.SHADOW_DESCEND_LEFT;
        return;
    }
    const height = Math.max(second, depth(right ? 3 : 0));
    const clear = (right ? [2, 3] : [1, 0]).every(
        (column) =>
            probeCreatureColumn(creature, collisions, column, -7 - height, 8, CollisionField.SOLID)
                .clear,
    );
    if (!clear || height > 4 || height < -1) turn(creature, right);
    else if (height <= 0) creature.pose = right ? Pose.SHADOW_RIGHT : Pose.SHADOW_LEFT;
    else
        creature.pose = (
            right
                ? [
                      Pose.SHADOW_ASCEND_2_RIGHT,
                      Pose.SHADOW_ASCEND_4_RIGHT,
                      Pose.SHADOW_ASCEND_6_RIGHT,
                      Pose.SHADOW_ASCEND_8_RIGHT,
                  ]
                : [
                      Pose.SHADOW_ASCEND_2_LEFT,
                      Pose.SHADOW_ASCEND_4_LEFT,
                      Pose.SHADOW_ASCEND_6_LEFT,
                      Pose.SHADOW_ASCEND_8_LEFT,
                  ]
        )[height - 1];
}

/** Original b03b..b833: target-aware movement, capture, two-column support and drowning. */
export function advanceShadow(creature, world) {
    const pose = creature.pose;
    if (rightPatrol.has(pose)) patrol(creature, world, true);
    else if (leftPatrol.has(pose)) patrol(creature, world, false);
    else if (pose >= Pose.SHADOW_ASCEND_2_RIGHT && pose <= Pose.SHADOW_ASCEND_8_LEFT)
        creature.pose = pose & 1 ? Pose.SHADOW_ASCEND_FINISH_LEFT : Pose.SHADOW_ASCEND_FINISH_RIGHT;
    else if (rightDescent.has(pose) || leftDescent.has(pose)) {
        const right = rightDescent.has(pose);
        if (
            creatureCellMatches(creature, world.collisions, right ? 0 : 2, -1, CollisionField.WATER)
        ) {
            creature.pose = right ? Pose.SHADOW_DROWN_RIGHT : Pose.SHADOW_DROWN_LEFT;
            world.playEffect(CreatureSound.WATER);
        } else descend(creature, world.collisions, right, false);
    } else if (pose >= Pose.SHADOW_DEATH_RIGHT && pose <= Pose.SHADOW_DROWN_LEFT)
        creature.pose = Pose.FINISH;
}
