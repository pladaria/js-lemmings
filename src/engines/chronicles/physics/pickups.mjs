import { CollisionProbe, ProbeStatus } from "../collision.mjs";
import {
    LemmingCommand as Command,
    LemmingPose as Pose,
    MotionCategory,
} from "../lemming-states.mjs";

/** Overlay 2:ccd8. Reserve reachable tools only once a lemming's feet have settled. */
export function queueNearbyPickup(lemming, collisions, inventory) {
    if (
        lemming.command === Command.TAKE_HERE ||
        lemming.command === Command.TAKE_AHEAD ||
        lemming.motion.pose === Pose.REST_FALL ||
        lemming.motion.pose === Pose.REST_LAST_FALL
    )
        return;
    const { x, y } = lemming.origin;
    const category = lemming.motion.category;
    const settled = category === MotionCategory.FALLING || category === MotionCategory.RESTING;
    for (const [position, command] of [
        [x, Command.TAKE_HERE],
        [x + lemming.direction * 8, Command.TAKE_AHEAD],
    ]) {
        const probe = collisions.probeColumn(position, y - 6, CollisionProbe.PICKUP);
        if (probe.status !== ProbeStatus.FULL) continue;
        const options = { held: lemming.carriedTool, excluded: lemming.previousPickup };
        const candidate = inventory.find(position, y - 6, options);
        if (settled) {
            if (candidate) {
                inventory.find(position, y - 6, { ...options, reserveFor: lemming });
                lemming.pendingPickup = candidate;
                lemming.command = command;
                return;
            }
            if (lemming.command === Command.SETTLE_FOR_PICKUP) lemming.command = null;
        } else if (category === MotionCategory.WALKING && candidate)
            lemming.command = Command.SETTLE_FOR_PICKUP;
    }
}
