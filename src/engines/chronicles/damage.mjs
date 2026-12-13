import { LemmingState as State, LemmingPose as Pose } from "./lemming-states.mjs";

const word = (value) => (value << 16) >> 16;
const unsigned = (value) => value & 65535;

/** Overlay 2:3c9f marks an actor for cleanup on the following actor update. */
export function markActorForRemoval(actor, regions) {
    if ([Pose.BLOCK, Pose.BLOCK_TURN].includes(actor.motion.pose))
        regions.setBlockerArea(actor.motion.x, actor.motion.y, false);
    actor.state = State.DYING;
    actor.pendingRemoval = true;
}

/** Original e103 blast box has an exclusive right edge and inclusive bottom edge. */
export function removeActorsInBlast(projectile, actors, regions) {
    const left = word(projectile.x - 20),
        right = word(projectile.x + 12);
    const top = word(projectile.y - 14),
        bottom = word(projectile.y + 6);
    for (const actor of actors) {
        const { x, y } = actor.motion;
        if (x >= left && x < right && y >= top && y <= bottom) markActorForRemoval(actor, regions);
    }
}

/** Original e16f uses different blast footprints for each creature sprite geometry. */
export function dismissCreaturesInBlast(projectile, creatures) {
    for (const creature of creatures) {
        const motion = creature.motion;
        let left, right, top, bottom, y;
        if (motion.width === 48) {
            left = projectile.x - 31;
            right = projectile.x - 11;
            top = projectile.y + 9;
            bottom = projectile.y + 44;
            y = motion.originY;
        } else {
            left = projectile.x - 25;
            right = projectile.x + 1;
            top = projectile.y - 20;
            bottom = projectile.y + 1;
            y = motion.y;
            if (motion.width === 16) {
                right = projectile.x + 17;
                if (motion.height === 18) bottom = projectile.y + 10;
                else {
                    left = projectile.x - 21;
                    top = projectile.y - 21;
                }
            }
        }
        if (
            unsigned(motion.x) >= unsigned(left) &&
            unsigned(motion.x) <= unsigned(right) &&
            unsigned(y) >= unsigned(top) &&
            unsigned(y) <= unsigned(bottom)
        )
            creature.dismiss();
    }
}

/** Original e284 hits the first vulnerable creature along the small Hadoken contact box. */
export function hitCreatureWithHadoken(projectile, creatures, sound) {
    const left = word(projectile.x + 2),
        right = word(projectile.x + 12);
    for (const creature of creatures) {
        const motion = creature.motion;
        const center = word(motion.x + (motion.width >>> 1));
        if (center < left || center > right) continue;
        let top = projectile.y - 16,
            bottom = projectile.y - 1;
        if (motion.width === 48) top = projectile.y - 34;
        else if (motion.width === 16) {
            bottom = projectile.y + 7;
            if (motion.height === 18) top = projectile.y - 9;
        }
        // The DOS branch reads the zero-width pool sentinel, so every supplied level uses y.
        if (
            unsigned(motion.y) >= unsigned(top) &&
            unsigned(motion.y) <= unsigned(bottom) &&
            creature.hit(sound)
        )
            return true;
    }
    return false;
}
