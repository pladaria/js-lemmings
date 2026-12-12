import { CreatureSound } from "../audio/cues.mjs";
import { CollisionField } from "../collision.mjs";
import { CreaturePose as Pose } from "../creature-states.mjs";
import { LemmingState as State, LemmingPose, LemmingCommand } from "../lemming-states.mjs";
import { creatureCellMatches, creatureSupportDepth } from "../physics/creature-probes.mjs";
import { findCreatureTarget } from "./targeting.mjs";

const HYPNOSIS_DURATION = 36;

function ageTarget(creature) {
    const target = creature.target;
    if (target?.hypnosisTimer && target.state !== State.FALLING)
        target.hypnosisTimer = (target.hypnosisTimer - 1) & 255;
}

function supported(creature, collisions, row) {
    return (
        creatureCellMatches(creature, collisions, 0, row, CollisionField.SOLID) ||
        creatureCellMatches(creature, collisions, 1, row, CollisionField.SOLID)
    );
}

function updateTarget(creature, world, right) {
    let target = creature.target;
    if (!target) {
        const scans = right
            ? [
                  [16, 4, -1],
                  [-8, -4, 1],
              ]
            : [
                  [-8, -4, 1],
                  [16, 4, -1],
              ];
        for (const [dx, width, facing] of scans) {
            target = findCreatureTarget(creature, world, dx, -14, width, 2, facing);
            if (target) break;
        }
        if (target && target.state !== State.HYPNOSIS_DEATH) {
            target.state = State.HYPNOTIZED;
            target.nextPose = LemmingPose.HYPNOTIZED;
            target.hypnosisTimer = HYPNOSIS_DURATION;
        }
        return;
    }
    if (target.motion.pose === LemmingPose.HYPNOTIZED) {
        target.nextPose = LemmingPose.NONE;
        target.state = State.WALKING;
        const distance = Math.abs(((target.motion.x - creature.origin.x) << 16) >> 16);
        if (distance > 64) creature.target = null;
        else if (!right) target.hypnosisTimer = HYPNOSIS_DURATION;
    } else if (!target.hypnosisTimer) {
        if (target.state !== State.HYPNOSIS_DEATH && target.state !== State.DYING) {
            creature.target = null;
            target.nextPose = LemmingPose.HYPNOSIS_DEATH_BEGIN;
            target.state = State.HYPNOSIS_DEATH;
            target.hypnosisTimer = 0;
        }
    } else {
        const enemyX = right ? creature.origin.x : creature.origin.x & 65535;
        const actorX = target.motion.x;
        const before = right ? actorX - 40 : (actorX - 40) & 65535;
        const after = right ? actorX + 24 : (actorX + 24) & 65535;
        if ((enemyX < before && target.direction > 0) || (after < enemyX && target.direction < 0))
            target.nextPose = LemmingPose.TURN;
    }
}

/** Original hypnosis, patrol, turn, falling and drowning decisions at 3f92:ac07..b03b. */
export function advanceHypnotist(creature, world) {
    const collisions = world.collisions;
    const { pose } = creature;
    if (pose === Pose.HIT || pose === Pose.FINISH) return;
    if (pose === Pose.HYPNOTIST_DROWN_FINISH || pose === Pose.HYPNOTIST_DEATH) {
        ageTarget(creature);
        if (creature.target) creature.target.state = State.WALKING;
        creature.pose = Pose.FINISH;
        return;
    }
    if (pose === Pose.HYPNOTIST_DROWN) {
        creature.pose = Pose.HYPNOTIST_DROWN_FINISH;
        return;
    }
    ageTarget(creature);
    if ([Pose.HYPNOTIST_FALL_BEGIN, Pose.HYPNOTIST_FALL, Pose.HYPNOTIST_FALL_LAST].includes(pose)) {
        if (creatureCellMatches(creature, collisions, 0, -1, CollisionField.WATER)) {
            creature.pose = Pose.HYPNOTIST_DROWN;
            world.playEffect(CreatureSound.WATER);
        } else
            creature.pose = supported(creature, collisions, 1)
                ? Pose.HYPNOTIST_LAND
                : supported(creature, collisions, 2)
                  ? Pose.HYPNOTIST_FALL_LAST
                  : Pose.HYPNOTIST_FALL;
        return;
    }
    for (const column of [0, 1])
        if (creatureCellMatches(creature, collisions, column, 1, CollisionField.CRUMBLING))
            world.contactSupport(creature.origin.x + column * 8, creature.origin.y + 2);
    const right = [Pose.HYPNOTIST_RIGHT, Pose.HYPNOTIST_TURN_RIGHT, Pose.HYPNOTIST_LAND].includes(
        pose,
    );
    updateTarget(creature, world, right);
    if (!supported(creature, collisions, 1)) creature.pose = Pose.HYPNOTIST_FALL_BEGIN;
    else {
        const depth = creatureSupportDepth(
            creature,
            collisions,
            right ? 2 : -1,
            -11,
            12,
            -3,
            CollisionField.SOLID,
        );
        creature.pose =
            depth === 0
                ? right
                    ? Pose.HYPNOTIST_RIGHT
                    : Pose.HYPNOTIST_LEFT
                : right
                  ? Pose.HYPNOTIST_TURN_LEFT
                  : Pose.HYPNOTIST_TURN_RIGHT;
    }
}
