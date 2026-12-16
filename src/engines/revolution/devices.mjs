import {
    Action,
    BODY_HEIGHT,
    GRAVITY_PAD,
    change,
    footX,
    bodyRow,
    baseY,
    wrap,
} from "./actions.mjs";

const EXIT_DISTANCE = 6;
const PORTAL_INSET = 0.1;
const BOOST_SECONDS = 5;

function contains(box, x, y) {
    return x >= box.left && x <= box.right && y >= box.bottom && y <= box.top;
}

// 0041d364 starts the sound before the pad actually flips the lemming.
export function checkGravitySounds(sim) {
    if (!sim.sound) return;
    for (const pad of sim.gravityPads) {
        if (
            pad.enabled &&
            sim.lemmings.some(
                (actor) =>
                    !actor.removed &&
                    !actor.transfer &&
                    contains(pad, wrap(footX(actor) + 2 * actor.direction), actor.y),
            )
        ) {
            sim.sound("antigrav", pad.position);
            return;
        }
    }
}

// 0041adbc reverses the actor around its centre. The cartwheel runs concurrently
// with falling and stops early on landing.
export function checkGravity(sim, actor) {
    const x = wrap(footX(actor));
    if (!(sim.cell(x, bodyRow(actor, -1)) & GRAVITY_PAD)) return false;
    const pad = sim.gravityPads.find(
        (p) => p.enabled && p.gravity === actor.gravity && contains(p, x, actor.y),
    );
    if (!pad) return false;
    pad.startedAt = sim.elapsed;
    actor.y += actor.gravity * BODY_HEIGHT;
    actor.gravity *= -1;
    change(actor, Action.FALL);
    const cycle = sim.actors.get(actor.species).animations.cartwheel.duration;
    actor.spinDuration = cycle * (actor.floater ? 0.5 : 1.5);
    return true;
}

export function checkDevices(sim, actor) {
    const y = baseY(actor);
    const gate = !actor.boost && sim.speedGates.find((g) => g.enabled && contains(g, actor.x, y));
    if (gate) {
        actor.boost = BOOST_SECONDS;
        sim.sound?.("speedpad", gate.position);
    }
    if (actor.lastPortal && !contains(actor.lastPortal, actor.x, y)) actor.lastPortal = null;
    for (const source of sim.portals.values()) {
        if (source === actor.lastPortal || !contains(source, actor.x, y)) continue;
        const target = sim.portals.get(source.destination);
        const animations = sim.actors.get(actor.species).animations;
        if (source.entrySound) sim.sound?.(source.entrySound, source);
        change(actor, source.entry);
        actor.transfer = {
            source,
            target,
            x: actor.x,
            y: actor.y,
            depth: actor.depth,
            scale: 1,
            entryTime: 4 * animations[source.entry].duration,
            exitTime: 4 * animations[target.exit].duration,
            beam: source.id,
            side: actor.x < source.x ? -1 : 1,
        };
        return true;
    }
    return false;
}

// 00434aef lifts the actor for two turns and closes the horizontal gap for
// two more. The delay between the two beams belongs to the source portal.
export function advanceTransfer(sim, actor, seconds) {
    const transfer = actor.transfer;
    const { source, target, entryTime, exitTime } = transfer;
    const exitStart = entryTime + source.delay;
    const end = exitStart + exitTime;
    actor.age += seconds;
    const offset = (actor.gravity < 0 ? BODY_HEIGHT : 0) + 2;
    if (actor.age < exitStart) {
        const lift = Math.min(1, (2 * actor.age) / entryTime);
        transfer.scale = Math.max(0, Math.min(1, 2 * (1 - actor.age / entryTime)));
        actor.y = transfer.y + (source.y + offset - transfer.y) * lift;
        actor.depth = transfer.depth + (source.depth - PORTAL_INSET - transfer.depth) * lift;
        actor.x = source.x + (transfer.x - source.x) * transfer.scale;
        if (actor.age >= entryTime) transfer.beam = null;
    } else {
        const progress = Math.min(1, (actor.age - exitStart) / exitTime);
        // 00434aef uses the source portal for both sounds, including arrival.
        if (transfer.beam !== target.id && target.exitSound && source.exitSound)
            sim.sound?.(source.exitSound, source);
        transfer.scale = progress;
        transfer.beam = target.id;
        transfer.side = actor.direction;
        actor.action = target.exit;
        actor.x = wrap(target.x + actor.direction * EXIT_DISTANCE * progress);
        actor.y = target.y + offset;
        actor.depth = target.depth - PORTAL_INSET;
        if (actor.age + 1e-9 >= end) {
            const remaining = Math.max(0, actor.age - end);
            actor.x = wrap(target.x + actor.direction * EXIT_DISTANCE);
            actor.lastPortal = target;
            actor.transfer = null;
            change(actor, Action.WALK);
            return remaining;
        }
    }
    return 0;
}
