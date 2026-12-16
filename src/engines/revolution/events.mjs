import { Action, ANY_EXIT, WEASEL, BODY_HEIGHT, baseY, change, wrap } from "./actions.mjs";
import { COLUMNS, ROWS } from "./resources/level.mjs";

export function createBalloons(exits) {
    return exits.map((exit) => ({
        ...exit,
        phase: Math.random() * 2 * Math.PI,
        restY: exit.y,
        gone: false,
    }));
}

function accepts(exit, species) {
    return species !== WEASEL && (exit.species === ANY_EXIT || exit.species === species);
}

// 0042686d bobs the basket over its fixed trigger. It leaves once both the
// hatch queue and the live population for this balloon are empty.
export function advanceBalloons(sim, dt) {
    for (const exit of sim.exits) {
        if (exit.gone) continue;
        exit.phase += Math.PI * dt;
        if (!exit.departing) {
            exit.y = exit.restY + 0.5 * Math.sin(exit.phase);
            exit.departing =
                !sim.hatches.some((h) => h.released < h.count && accepts(exit, h.species)) &&
                !sim.lemmings.some((a) => !a.removed && accepts(exit, a.species));
            continue;
        }
        exit.x = wrap(exit.x + dt * 0.5);
        exit.depth += dt * 0.5;
        exit.y += dt * 5;
        exit.gone = exit.y >= ROWS;
    }
}

// 00417fc4 aims two units above the balloon origin. Action 42 uses the
// falling clip turned a quarter turn toward the basket.
export function boardBalloon(sim, actor) {
    const y = baseY(actor);
    const exit = sim.exits.find(
        (e) =>
            !e.departing &&
            accepts(e, actor.species) &&
            actor.x >= e.left &&
            actor.x <= e.right &&
            y >= e.bottom &&
            y <= e.top,
    );
    if (!exit) return false;
    const dx = exit.x - actor.x,
        dz = exit.depth - actor.depth;
    const speed = Math.hypot(dx, exit.y + 2 - y, dz);
    if (actor.action === Action.BLOCK) sim.markBlocker(actor, false);
    change(actor, Action.FALL);
    actor.boarding = { x: actor.x, y, depth: actor.depth, dx, dz, speed };
    actor.countdown = 0;
    actor.boost = 0;
    return true;
}

// 0041816a awards the rescue at the end of the one-second jump.
export function advanceBoarding(sim, actor, dt) {
    const { x, y, depth, dx, dz, speed } = actor.boarding;
    const t = (actor.age = Math.min(1, actor.age + dt));
    actor.x = wrap(x + dx * t);
    actor.depth = depth + dz * t;
    actor.y = y + (actor.gravity < 0 ? BODY_HEIGHT : 0) + actor.gravity * t * (speed - 12.5 * t);
    if (t >= 1 - 1e-9) {
        actor.removed = true;
        sim.saved++;
        sim.sound?.("yippee", actor);
    }
}

const signed = () => Math.random() * 2 - 1;
const parts = [0, 1, 2, 2, 3, 3];

// 0041697e moves the body one unit along gravity before action 00408227.
export function blastHeight(actor) {
    return baseY(actor) - actor.gravity + BODY_HEIGHT / 2;
}

// 0040b3ec (landing) and 00408227 (explosion) use different velocity
// callbacks, but both use the same six animated pieces from BITS.SPR.
export function impact(sim, actor, cause = "fall") {
    const explosion = cause === "explosion";
    const trap = cause === "trap";
    if (explosion || !trap) sim.sound?.(explosion ? "explode" : "fallsplat", actor);
    actor.removed = true;
    const first = actor.species === WEASEL ? 4 : 0;
    const y = explosion ? blastHeight(actor) : baseY(actor);
    const speed = explosion ? 50 : 20;
    const lift = explosion ? BODY_HEIGHT / 2 : trap ? 4 : 4 * actor.gravity;
    const origin = { x: actor.x, y, depth: actor.depth };
    const impulse = { up: lift, outward: Number(trap), offset: explosion ? -lift : 0 };
    for (const clip of parts) {
        sim.particles.push({
            ...origin,
            impulse,
            clip: first + clip,
            // Trap action 21 selects velocity callback 12 (00493589).
            vx: trap ? 6 * signed() : speed * signed(),
            vy: trap ? 15 + 5 * Math.random() : speed * signed(),
            vz: trap ? 2 * Math.random() : 50 * signed(),
            age: 0,
            duration: explosion ? 4 : 4 + 2 * signed(),
        });
    }
    const sparks = explosion ? 100 : 10;
    const spread = explosion ? 100 : trap ? 10 : 20;
    const color = explosion ? [1, 32 / 255, 32 / 255] : [1, 127 / 255, 127 / 255];
    // 0043f4f0 sends sparks radially away from the blast. Landing
    // sparks start above the fragments, with the same launch vector.
    const sparkImpulse = explosion
        ? { up: 40, outward: 10 }
        : trap
          ? impulse
          : { ...impulse, offset: -lift };
    for (let i = 0; i < sparks; i++) {
        sim.particles.push({
            ...origin,
            clip: null,
            color,
            y: explosion || trap ? y : y + lift,
            impulse: sparkImpulse,
            vx: spread * signed(),
            vy: spread * signed(),
            vz: (trap || explosion ? spread : 50) * signed(),
            age: 0,
            duration: (explosion ? 2 : 4) * (1 + 0.5 * signed()),
        });
    }
}

// 0040c960 emits eight solid pieces followed by four flat chips. The
// fragments retain the texture of the destroyed cell.
export function breakTerrain(sim, x, y, direction = 0, interval = 0.02) {
    const duration = 1 + (1.75 * y) / ROWS;
    const angle = (x * Math.PI * 2) / COLUMNS;
    const outward = Math.random() * 10;
    const sideways = direction * 5;
    const vx = sideways * Math.cos(angle) - outward * Math.sin(angle);
    const vz = sideways * Math.sin(angle) + outward * Math.cos(angle);
    for (let i = 0; i < 12; i++) {
        sim.debris.push({
            x: wrap(x),
            y,
            depth: ((i % 4) + 0.5) / 4,
            vx: vx + 10 * signed(),
            vy: 20 + 10 * signed(),
            vz: vz + 10 * signed(),
            age: -interval * i,
            duration,
            spin: signed(),
            tilt: signed(),
            flat: i >= 8,
            corners: Array.from({ length: i >= 8 ? 4 : 8 }, (_, j) => [
                (j % 4 === 0 || j % 4 === 3 ? -0.5 : 0.5) + 0.4 * signed(),
                (j < 4 ? -0.5 : 0.5) + 0.4 * signed(),
                (j % 4 < 2 ? -0.5 : 0.5) + 0.4 * signed(),
            ]),
        });
    }
}

// A weasel punch and a closing gate set the same flag in updateLemmingActions.
// Action 37 launches a whole sprite using velocity callback 8, not the BITS sheet.
export function knockAway(sim, actor) {
    actor.removed = true;
    sim.airborne.push({
        x: actor.x,
        y: baseY(actor),
        depth: actor.depth,
        gravity: 1,
        species: actor.species,
        direction: actor.direction,
        action: Math.random() < 0.5 ? Action.CARTWHEEL : Action.FALL,
        vy: 10 + BODY_HEIGHT / 2 + signed(),
        outward: 2 + signed(),
        age: 0,
        duration: 4 + 2 * signed(),
    });
}

// 00404261 releases ten bubbles on first contact with water. The second
// emitter in 00404372 operates only five to ten units below the surface.
export function enterPool(sim, actor) {
    const { pool, x, y, depth } = actor;
    if (pool.lava) sim.sound?.("die", actor);
    if (!pool.lava && !pool.acid) {
        for (let i = 0; i < 10; i++)
            sim.spray.push({
                name: "bubbles",
                x,
                y: Math.max(0, y - 2),
                depth,
                age: 0,
                duration: 0.5,
                vx: 3 * signed(),
                vy: 10 + 4 * Math.random(),
                vz: 3 * signed(),
            });
    }
}

// 00404372 creates a new three-particle smoke emitter on each lava update.
// Use the same fixed cadence as the submerged bubbles, independent of rendering.
export function emitWhileSinking(sim, actor, seconds, speed) {
    const top = actor.pool.bottom + actor.pool.depth;
    if (!actor.playedBubbles && top - actor.y > 5 && sim.sound?.("bubble", actor))
        actor.playedBubbles = true;
    const first = Math.floor(actor.age * 60 + 1e-8);
    const last = Math.floor((actor.age + seconds) * 60 + 1e-8);
    for (let i = first + 1; i <= last; i++) {
        const offset = i / 60 - actor.age;
        const y = actor.y - actor.gravity * speed * offset;
        if (actor.gravity > 0 ? y < actor.pool.bottom + 1 : y > top - 1) break;
        if (actor.pool.lava) {
            for (let j = 0; j < 3; j++) {
                const age = seconds - offset - j / 6;
                if (age >= 0.5) continue;
                sim.spray.push({
                    name: "smoke",
                    x: actor.x,
                    y: y - (actor.gravity < 0 ? BODY_HEIGHT : 0),
                    depth: actor.depth,
                    age,
                    duration: 0.5,
                    vx: 3 * signed(),
                    vy: 10 + 4 * Math.random(),
                    vz: 3 * signed(),
                });
            }
            continue;
        }
        if (top - y <= 5 || top - y >= 10 || Math.random() < 0.3) continue;
        const count = 1 + Math.floor(Math.random() * 3);
        for (let j = 0; j < count; j++)
            sim.spray.push({
                name: "bubbles",
                x: wrap(actor.x + actor.direction * 2),
                y,
                depth: 0.5,
                age: seconds - offset,
                duration: Math.random(),
                vx: 2 * signed(),
                vy: 4 * Math.random(),
                vz: Math.random(),
            });
    }
}
