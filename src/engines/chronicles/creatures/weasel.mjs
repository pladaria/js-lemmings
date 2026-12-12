import { CreatureSound } from "../audio/cues.mjs";
import { CollisionField } from "../collision.mjs";
import { CreaturePose as Pose } from "../creature-states.mjs";
import {
    LemmingPose as ActorPose,
    LemmingState as State,
    MotionCategory,
} from "../lemming-states.mjs";
import { ConstructionSlope } from "../physics/building.mjs";
import {
    probeCreatureColumn,
    probeCreatureRow,
    creatureSupportDepth,
} from "../physics/creature-probes.mjs";

const word = (value) => (value << 16) >> 16;
const unsigned = (value) => value & 65535;
const Interest = Object.freeze({ ORDINARY: 0, DISTRACTING: 1, SPECIAL_BLOCKER: 15, NUKED: 255 });
const rightAttack = new Set([
    Pose.WEASEL_ATTACK_BEGIN_RIGHT,
    Pose.WEASEL_ATTACK_RIGHT,
    Pose.WEASEL_DESCEND_SLOW_RIGHT,
    Pose.WEASEL_DESCEND_RIGHT,
    Pose.WEASEL_DESCEND_FAST_RIGHT,
]);
const leftAttack = new Set([
    Pose.WEASEL_ATTACK_BEGIN_LEFT,
    Pose.WEASEL_ATTACK_LEFT,
    Pose.WEASEL_DESCEND_SLOW_LEFT,
    Pose.WEASEL_DESCEND_LEFT,
    Pose.WEASEL_DESCEND_FAST_LEFT,
]);

const verticalBuilder = (actor) =>
    actor.state === State.CONSTRUCTING && actor.constructionSlope === ConstructionSlope.VERTICAL;
const stationary = (actor) =>
    actor.state === State.BLOCKING ||
    verticalBuilder(actor) ||
    actor.motion.pose === ActorPose.REST;
const distracted = (actor) =>
    stationary(actor) ||
    actor.state === State.CONSTRUCTING ||
    actor.motion.pose === ActorPose.TOOL_REST;

function refreshInterest(actor, previous) {
    if (stationary(actor) && previous) {
        if (actor.enemyInterest !== Interest.SPECIAL_BLOCKER)
            actor.enemyInterest = Interest.DISTRACTING;
    } else if (actor.enemyInterest !== Interest.NUKED)
        actor.enemyInterest = distracted(actor) ? Interest.DISTRACTING : Interest.ORDINARY;
}

/** Original ba94 prefers an approaching actor, with separate rules for occupied tool users. */
export function findWeaselTarget(creature, world, right) {
    if (!world.lemmings.length) return creature.target;
    const { x, y } = creature.origin;
    let left = word(x + 16);
    let rightEdge = word(left + (right ? 64 : -64));
    if (unsigned(left) > unsigned(rightEdge)) [left, rightEdge] = [rightEdge, left];
    const bottom = word(y + 64);
    const inside = (actor) =>
        !actor.removed &&
        actor.motion.x >= left &&
        actor.motion.x <= rightEdge &&
        actor.motion.y >= y &&
        actor.motion.y <= bottom;
    const eligible = (actor) =>
        actor.state !== State.DYING &&
        actor.state !== State.GRABBED &&
        actor.state !== State.JUMPING;
    const old = creature.target;
    if (old) {
        refreshInterest(old, true);
        if (
            eligible(old) &&
            ![ActorPose.SPLAT, ActorPose.REST_SPLAT].includes(old.motion.pose) &&
            old.enemyInterest === Interest.ORDINARY &&
            inside(old) &&
            Number(old.direction > 0) === creature.targetDirection
        )
            return old;
    }
    let target = null;
    for (const actor of world.lemmings) {
        refreshInterest(actor, false);
        if (!eligible(actor) || !inside(actor)) continue;
        if (
            (right && actor.direction < 0) ||
            (!right && actor.direction > 0) ||
            actor.enemyInterest === Interest.DISTRACTING
        ) {
            target = actor;
            if (right) rightEdge = actor.motion.x;
            else left = actor.motion.x;
        }
    }
    creature.target = target;
    return target;
}

function columnsClear(creature, collisions, bottom) {
    const rows = ((word(bottom - creature.origin.y) & 65535) >>> 1) & 255;
    return [1, 2, 3, 4].every(
        (column) =>
            probeCreatureColumn(creature, collisions, column, 0, rows, CollisionField.SOLID).clear,
    );
}

function canRetract(creature, collisions) {
    return (
        unsigned(creature.spawnY) < unsigned(creature.origin.y) &&
        [-20, -22, -24].every(
            (dy) => probeCreatureRow(creature, collisions, 8, dy, 4, CollisionField.SOLID).clear,
        )
    );
}

function effect(creature, world, right, offset, direction) {
    world.addMotionEffect(
        creature.origin.x + (right ? 20 : 12),
        creature.origin.y - 8,
        world.motions.effectClip(offset),
        { direction, behindActors: true },
    );
}

function withdraw(creature, world, right) {
    const retract = canRetract(creature, world.collisions);
    creature.pose = retract
        ? right
            ? Pose.WEASEL_RETRACT_RIGHT
            : Pose.WEASEL_RETRACT_LEFT
        : right
          ? Pose.WEASEL_ATTACK_PAUSE_RIGHT
          : Pose.WEASEL_ATTACK_PAUSE_LEFT;
    return retract;
}

function grab(creature, world, right) {
    const target = creature.target;
    if (target.state === State.JUMPING || target.state === State.GRABBED) return;
    creature.pose = right ? Pose.WEASEL_BITE_RIGHT : Pose.WEASEL_BITE_LEFT;
    if ([ActorPose.SWIM, ActorPose.DROWN].includes(target.motion.pose)) target.state = State.DYING;
    else {
        target.nextPose = ActorPose.GRABBED_BEGIN;
        target.state = State.GRABBED;
    }
    target.command = null;
    target.motion.remaining = 0;
    // The original renderer now reads frame zero of the interrupted queue.
    target.frame = target.motion.frames?.[0] ?? target.frame;
    if (target.motion.category === MotionCategory.FALLING)
        target.motion.originX = word(target.motion.originX + (right ? -8 : 8));
    creature.victim = target;
    effect(creature, world, right, right ? 0x53b3 : 0x53f2, right ? 1 : 0);
    world.playEffect(CreatureSound.CAPTURE);
}

function pursue(creature, world, right) {
    const target = creature.target;
    let clear = false;
    if (target) {
        const facing =
            target.state === State.BLOCKING ||
            verticalBuilder(target) ||
            target.motion.pose === ActorPose.TOOL_REST
                ? 3
                : Number(target.direction > 0);
        if (creature.targetDirection !== facing && target.enemyInterest !== Interest.DISTRACTING) {
            creature.pose = right ? Pose.WEASEL_RETRACT_RIGHT : Pose.WEASEL_RETRACT_LEFT;
            return;
        }
        clear = columnsClear(creature, world.collisions, creature.targetY);
    }
    if (!clear) {
        withdraw(creature, world, right);
        return;
    }
    const dx = word(
        right ? target.motion.x - creature.origin.x - 24 : creature.origin.x + 8 - target.motion.x,
    );
    const dy = word(target.motion.y - creature.origin.y + 8);
    const height = word(creature.targetY - creature.origin.y);
    if (dy >= 0 && dy <= 6 && dx >= -5 && dx <= 3) grab(creature, world, right);
    else if (height <= 0) withdraw(creature, world, right);
    else if (height < word(dx * 4))
        creature.pose = right ? Pose.WEASEL_ATTACK_RIGHT : Pose.WEASEL_ATTACK_LEFT;
    else {
        const ratio = Math.trunc(dx / height);
        const poses = right
            ? [
                  Pose.WEASEL_DESCEND_FAST_RIGHT,
                  Pose.WEASEL_DESCEND_RIGHT,
                  Pose.WEASEL_DESCEND_SLOW_RIGHT,
              ]
            : [
                  Pose.WEASEL_DESCEND_FAST_LEFT,
                  Pose.WEASEL_DESCEND_LEFT,
                  Pose.WEASEL_DESCEND_SLOW_LEFT,
              ];
        creature.pose = poses[ratio < 1 ? 0 : ratio < 2 ? 1 : 2];
    }
}

function beginPursuit(creature, world, right) {
    const target = findWeaselTarget(creature, world, right);
    const distance = target
        ? word(
              right
                  ? target.motion.x - creature.origin.x - 24
                  : creature.origin.x + 8 - target.motion.x,
          )
        : 0;
    const stationaryTarget =
        target &&
        (target.state === State.BLOCKING ||
            [ActorPose.TOOL_REST, ActorPose.REST].includes(target.motion.pose));
    const clear =
        target &&
        (distance <= 0 || !stationaryTarget) &&
        columnsClear(creature, world.collisions, target.motion.y + 14);
    if (!clear) {
        creature.pose = right ? Pose.WEASEL_STEP_RIGHT : Pose.WEASEL_STEP_LEFT;
        return;
    }
    creature.pose = right ? Pose.WEASEL_ATTACK_BEGIN_RIGHT : Pose.WEASEL_ATTACK_BEGIN_LEFT;
    const depth = creatureSupportDepth(
        creature,
        world.collisions,
        right ? 3 : 1,
        0,
        32,
        0,
        CollisionField.SOLID,
    );
    creature.targetY = word((32 - depth) * 2 + creature.origin.y - 10);
    creature.targetDirection = right ? 0 : 1;
}

/** Weasel patrol, reaching, capture and retraction retain the original clip-boundary decisions. */
export function advanceWeasel(creature, world) {
    const pose = creature.pose;
    if (pose === Pose.WEASEL_RIGHT || pose === Pose.WEASEL_LEFT) {
        beginPursuit(creature, world, pose === Pose.WEASEL_RIGHT);
    } else if (
        [
            Pose.WEASEL_STEP_RIGHT,
            Pose.WEASEL_ATTACK_PAUSE_RIGHT,
            Pose.WEASEL_STEP_LEFT,
            Pose.WEASEL_ATTACK_PAUSE_LEFT,
        ].includes(pose)
    ) {
        const right = pose === Pose.WEASEL_STEP_RIGHT || pose === Pose.WEASEL_ATTACK_PAUSE_RIGHT;
        const clear = probeCreatureColumn(
            creature,
            world.collisions,
            right ? 6 : -1,
            -14,
            14,
            CollisionField.SOLID,
        ).clear;
        creature.pose = clear
            ? right
                ? Pose.WEASEL_RIGHT
                : Pose.WEASEL_LEFT
            : right
              ? Pose.WEASEL_TURN_LEFT
              : Pose.WEASEL_TURN_RIGHT;
    } else if (pose === Pose.WEASEL_TURN_LEFT) creature.pose = Pose.WEASEL_LEFT;
    else if (pose === Pose.WEASEL_TURN_RIGHT) creature.pose = Pose.WEASEL_RIGHT;
    else if (rightAttack.has(pose) || leftAttack.has(pose))
        pursue(creature, world, rightAttack.has(pose));
    else if (pose === Pose.WEASEL_RETRACT_RIGHT || pose === Pose.WEASEL_RETRACT_LEFT) {
        const right = pose === Pose.WEASEL_RETRACT_RIGHT;
        if (!creature.target && !creature.victim) pursue(creature, world, right);
        else if (withdraw(creature, world, right)) {
            if (creature.victim)
                effect(creature, world, right, right ? 0x5431 : 0x5468, right ? 0 : 1);
        } else if (creature.victim) {
            creature.pose = right ? Pose.WEASEL_CHEW_RIGHT : Pose.WEASEL_CHEW_LEFT;
            effect(creature, world, right, right ? 0x5345 : 0x537c, right ? 1 : 0);
            world.playEffect(CreatureSound.CHEW);
        }
    } else if (pose === Pose.WEASEL_BITE_RIGHT || pose === Pose.WEASEL_BITE_LEFT) {
        const right = pose === Pose.WEASEL_BITE_RIGHT;
        if (withdraw(creature, world, right)) {
            if (creature.victim)
                effect(creature, world, right, right ? 0x5431 : 0x5468, right ? 0 : 1);
        } else creature.pose = right ? Pose.WEASEL_ATTACK_RIGHT : Pose.WEASEL_ATTACK_LEFT;
    } else if (pose === Pose.WEASEL_CHEW_RIGHT || pose === Pose.WEASEL_CHEW_LEFT) {
        creature.pose =
            pose === Pose.WEASEL_CHEW_RIGHT ? Pose.WEASEL_ATTACK_RIGHT : Pose.WEASEL_ATTACK_LEFT;
        creature.target = creature.victim = null;
    } else if (pose === Pose.WEASEL_DEATH) creature.pose = Pose.FINISH;
}
