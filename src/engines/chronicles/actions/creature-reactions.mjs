import { CollisionProbe, ProbeStatus } from "../collision.mjs";
import { LemmingPose as Pose, LemmingState as State } from "../lemming-states.mjs";

const directional = new Map([
    [Pose.GRABBED_BEGIN, [0x47f1, 0x49bf]],
    [Pose.GRABBED_MIDDLE, [0x4757, 0x4925]],
    [Pose.GRABBED_END, [0x46bd, 0x488b]],
    [Pose.HYPNOTIZED, [0x507d, 0x50ef]],
]);
const hypnosisDeath = new Map([
    [Pose.HYPNOSIS_DEATH_BEGIN, [0x4b8d, 0x4d5b]],
    [Pose.HYPNOSIS_DEATH_MIDDLE, [0x4af3, 0x4cc1]],
    [Pose.HYPNOSIS_DEATH_END, [0x4a59, 0x4c27]],
]);
const deathSounds = new Map([
    [4, 16],
    [10, 33],
    [5, 35],
]);

/** Overlay 2:6dd4..6f22 selects each tribe's original enemy-contact animations. */
export function creatureReactionOffset(pose, direction, lemmingStyle, phase) {
    if (pose === Pose.CAPTURED)
        return (direction > 0 ? [0x4e97, 0x4df5] : [0x4fdb, 0x4f39])[Number(phase)];
    if (directional.has(pose)) return directional.get(pose)[direction > 0 ? 0 : 1];
    return hypnosisDeath.get(pose)?.[lemmingStyle === 5 ? 1 : 0] ?? null;
}

export function creatureReactionEvents(lemming, world) {
    const pose = lemming.motion.pose;
    switch (pose) {
        case Pose.GRABBED_BEGIN:
            lemming.state = State.GRABBED;
            lemming.nextPose = Pose.GRABBED_MIDDLE;
            break;
        case Pose.GRABBED_MIDDLE:
            lemming.nextPose = Pose.GRABBED_END;
            break;
        case Pose.CAPTURED:
            lemming.command = null;
        case Pose.GRABBED_END:
        case Pose.HYPNOSIS_DEATH_END:
            lemming.state = State.DYING;
            break;
        case Pose.HYPNOSIS_DEATH_BEGIN:
            lemming.nextPose = Pose.HYPNOSIS_DEATH_MIDDLE;
            break;
        case Pose.HYPNOSIS_DEATH_MIDDLE: {
            lemming.nextPose = Pose.HYPNOSIS_DEATH_END;
            const sound = deathSounds.get(world.lemmingStyle);
            if (sound !== undefined) world.playEffect(sound);
            break;
        }
        case Pose.HYPNOTIZED:
            world.playEffect(18);
            break;
    }
}

/** Original 7c0b keeps grabbed/dying lemmings falling during their animation. */
export function creatureReactionFrameEvents(lemming, collisions) {
    const pose = lemming.motion.pose;
    if (pose < Pose.GRABBED_BEGIN || pose > Pose.HYPNOSIS_DEATH_END) return;
    const { x, y } = lemming.origin;
    for (const column of [x, x + lemming.direction * 8]) {
        const contact = collisions.probeColumn(column, y + 2, CollisionProbe.FALLING_SUPPORT);
        lemming.fall.probeDepth = contact.occupancy ? 32 - Math.clz32(contact.occupancy) : 0;
        if (lemming.fall.probeDepth === 4) return;
    }
    lemming.motion.originY = ((y + 2) << 16) >> 16;
    if (collisions.probeColumn(x, y - 2, CollisionProbe.WATER).status !== ProbeStatus.CLEAR) {
        lemming.motion.remaining = 0;
        lemming.state = State.DYING;
        lemming.removed = true;
    }
}

/** The hypnosis indicator starts once per new actor clip, except the two walking poses. */
export function queueHypnosisEffect(lemming, world, motions) {
    if (lemming.hypnosisTimer && ![Pose.WALK, Pose.WALK_TRANSITION].includes(lemming.motion.pose))
        world.addMotionEffect(lemming.motion.x - 4, lemming.motion.y, motions.effectClip(0x5dc3), {
            behindActors: true,
            direction: 1,
        });
}
