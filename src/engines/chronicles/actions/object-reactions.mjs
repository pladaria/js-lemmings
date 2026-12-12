import { LemmingPose as Pose, LemmingState as State } from "../lemming-states.mjs";
import { queueHypnosisEffect } from "./creature-reactions.mjs";

// Contact IDs come from each style's own collision cells. The clips remain edition assets.
const reactions = new Map([
    [1, Pose.EXIT_APPROACH],
    [2, Pose.CONTACT_SHORT_DEATH],
    [3, Pose.CONTACT_LONG_DEATH],
    [4, Pose.CONTACT_SHORT_DEATH],
    [5, Pose.CONTACT_FALL_BEGIN],
    [6, Pose.CONTACT_FALL_DEATH],
    [7, Pose.CONTACT_LIFT_BEGIN],
    [8, Pose.CONTACT_STAGGER_DEATH],
    [9, Pose.CONTACT_DELAYED_DEATH],
    [10, Pose.CONTACT_COLLAPSE_DEATH],
]);
const clips = new Map([
    [Pose.EXIT_SHRINK, [0x25ff, 0x2671]],
    [Pose.EXIT_APPROACH, [0x26e3, 0x2715]],
    [Pose.EXIT_WAIT, [0x2747, 0x2779]],
    [Pose.CONTACT_SHORT_DEATH, [0x2967, 0x2989]],
    [Pose.CONTACT_LONG_DEATH, [0x29ab, 0x2a0d]],
    [Pose.CONTACT_DELAYED_DEATH, [0x2a6f, 0x2b11]],
    [Pose.CONTACT_DELAYED_DEATH_END, [0x2bb3, 0x2bb3]],
    [Pose.CONTACT_STAGGER_DEATH, [0x2c0d, 0x2c77]],
    [Pose.CONTACT_COLLAPSE_DEATH, [0x3105, 0x31af]],
    [Pose.CONTACT_LIFT_BEGIN, [0x2cc1, 0x2d95]],
    [Pose.CONTACT_LIFT_END, [0x2d4b, 0x2e1f]],
    [Pose.CONTACT_FALL_DEATH, [0x2e69, 0x2ecb]],
    [Pose.CONTACT_FALL_BEGIN, [0x2f2d, 0x3019]],
    [Pose.CONTACT_FALL_END, [0x2faf, 0x309b]],
]);
const terminal = new Set([
    Pose.EXIT_SHRINK,
    Pose.CONTACT_SHORT_DEATH,
    Pose.CONTACT_LONG_DEATH,
    Pose.CONTACT_DELAYED_DEATH_END,
    Pose.CONTACT_STAGGER_DEATH,
    Pose.CONTACT_COLLAPSE_DEATH,
    Pose.CONTACT_LIFT_END,
    Pose.CONTACT_FALL_DEATH,
    Pose.CONTACT_FALL_END,
]);

/** Actor state ten and its per-contact animation transitions, overlay 2:4386..4440. */
export function advanceObjectReaction(actor, world, motions) {
    const previous = actor.motion.pose;
    let pose = reactions.get(actor.contactKind);
    if (!pose) throw new RangeError(`Unknown Chronicles object contact ${actor.contactKind}`);
    actor.command = null;
    if (
        pose === Pose.EXIT_APPROACH &&
        (previous === Pose.EXIT_APPROACH || previous === Pose.EXIT_WAIT)
    )
        pose = world.objectContacts.canEnterExit(actor) ? Pose.EXIT_SHRINK : Pose.EXIT_WAIT;
    else if (pose === Pose.CONTACT_DELAYED_DEATH && previous === pose)
        pose = Pose.CONTACT_DELAYED_DEATH_END;
    else if (pose === Pose.CONTACT_LIFT_BEGIN && previous === pose) pose = Pose.CONTACT_LIFT_END;
    else if (pose === Pose.CONTACT_FALL_BEGIN && previous === pose) pose = Pose.CONTACT_FALL_END;
    actor.motion.pose = pose;
    actor.nextPose = Pose.NONE;
    queueHypnosisEffect(actor, world, motions);
    actor.motion.append(motions.clip(clips.get(pose)[actor.direction > 0 ? 0 : 1]));
    if (pose === Pose.CONTACT_LIFT_BEGIN) {
        actor.nextPose = Pose.CONTACT_LIFT_END;
        world.playEffect(29);
    }
    if (pose === Pose.CONTACT_FALL_BEGIN) actor.nextPose = Pose.CONTACT_FALL_END;
    if (terminal.has(pose)) actor.state = State.DYING;
}
