import { CollisionProbe, ProbeStatus } from "../collision.mjs";
import { ActorSound } from "../audio/cues.mjs";
import { LemmingPose as Pose } from "../lemming-states.mjs";

/** A Hadoken has already consumed its tool before this release frame. */
export function attackingFrameEvents(lemming, world) {
    if (
        (lemming.motion.pose === Pose.HADOKEN || lemming.motion.pose === Pose.HADOKEN_SETTLED) &&
        lemming.motion.remaining === 7
    ) {
        world.fireHadoken(
            lemming.origin.x - (lemming.direction < 0 ? 16 : 0),
            lemming.origin.y - 14,
            lemming.direction,
        );
        world.playEffect(ActorSound.HADOKEN);
    }
    if (lemming.motion.pose === Pose.THROW_GRENADE && lemming.motion.remaining === 8) {
        let { x, y } = lemming.origin;
        y -= 10;
        if (lemming.direction > 0) {
            x += 4;
            const contact = world.collisions.probeColumn(x, y, CollisionProbe.FALLING_SUPPORT);
            if (contact.status !== ProbeStatus.CLEAR) x -= 8;
        }
        world.throwGrenade(x, y, lemming.direction);
        lemming.consumeTool();
    }
}
