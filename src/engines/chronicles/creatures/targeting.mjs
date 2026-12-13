import { CollisionProbe, ProbeStatus } from "../collision.mjs";
import { LemmingState as State } from "../lemming-states.mjs";

const word = (value) => (value << 16) >> 16;
const unsigned = (value) => value & 65535;

/** Overlay 2:b920 clips a target rectangle against two eight-pixel headroom probes. */
export function findCreatureTarget(creature, world, dx, dy, columns, rows, facing = null) {
    const { x, y } = creature.origin;
    let probeX = word(x + dx);
    let remaining = columns;
    do {
        const blocked = [y - 22, y - 14].some(
            (probeY) =>
                world.collisions.probeColumn(probeX, probeY, CollisionProbe.FALLING_SUPPORT)
                    .status !== ProbeStatus.CLEAR,
        );
        if (blocked) {
            columns = word(columns - remaining);
            break;
        }
        probeX = word(probeX + (remaining < 0 ? -8 : 8));
        remaining += remaining < 0 ? 1 : -1;
    } while (remaining);
    let left = word(x + dx);
    let right = Math.max(0, word(columns * 8 + left));
    if (unsigned(left) > unsigned(right)) [left, right] = [right, left];
    let top = word(y + dy);
    let bottom = Math.max(0, word(rows * 8 + top));
    if (unsigned(top) > unsigned(bottom)) [top, bottom] = [bottom, top];
    // With no actor list the original preserves the old reference.
    if (!world.lemmings.length) return creature.target;
    let target = null;
    for (const actor of world.lemmings) {
        if (
            actor.removed ||
            actor.state === State.DYING ||
            actor.state === State.GRABBED ||
            actor.motion.x < left ||
            actor.motion.x > right ||
            actor.motion.y < top ||
            actor.motion.y > bottom ||
            (facing !== null && actor.direction !== facing)
        )
            continue;
        target = actor;
        if (creature.direction < 0) {
            if (unsigned(left) < unsigned(actor.motion.x)) left = actor.motion.x;
        } else if (unsigned(actor.motion.x) < unsigned(right)) right = actor.motion.x;
    }
    creature.target = target;
    return target;
}
