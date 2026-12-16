import { impact, knockAway } from "./events.mjs";
import { COLUMNS } from "./resources/level.mjs";
import { baseY, Action, change, PUNCHES, WEASEL, GATE, STEEL, SOLID } from "./actions.mjs";

export const GATE_SPEED = 3;

function activate(sim, links) {
    for (const { id, enable, route } of links) {
        if (route !== undefined) {
            const { motion } = sim.devices.get(id);
            motion.requested = route;
            continue;
        }
        const gate = sim.gates.find((gate) => gate.id === id);
        if (gate) {
            if (enable) gate.passed = 0;
            gate.closeAt = Infinity;
            const target = enable ? 0 : 1;
            if (gate.target !== target) sim.sound?.("rumble", gate.soundOrigin);
            gate.target = target;
            sim.terrainRevision++;
        }
        const device = sim.devices.get(id);
        if (device) device.enabled = enable;
        const section = sim.water.find((section) => section.id === id);
        if (section) section.target = enable ? section.maxDepth : section.minDepth;
    }
}

function inside(actor, box) {
    const { x } = actor;
    const y = baseY(actor);
    return x >= box.left && x < box.right && y >= box.bottom && y < box.top;
}

// Invisible sensors have separate entry and release commands (0043728f).
export function checkSensors(sim) {
    for (const pad of sim.pads) {
        if (!pad.enabled || !pad.releaseLinks) continue;
        const occupied = sim.lemmings.some(
            (actor) =>
                !actor.removed &&
                !actor.transfer &&
                !actor.boarding &&
                actor.x >= pad.left &&
                actor.x <= pad.right &&
                baseY(actor) >= pad.bottom &&
                baseY(actor) <= pad.top,
        );
        if (occupied === pad.pressed) continue;
        pad.pressed = occupied;
        activate(sim, occupied ? pad.links : pad.releaseLinks);
    }
}

// 004263f4 chooses one of four attacks and waits for that clip before walking again.
export function checkWeasels(sim) {
    for (const enemy of sim.lemmings) {
        if (
            enemy.species !== WEASEL ||
            enemy.removed ||
            enemy.transfer ||
            enemy.action !== Action.WALK ||
            !sim.supported(enemy)
        )
            continue;
        const victim = sim.lemmings.find(
            (actor) =>
                actor.species !== WEASEL &&
                !actor.removed &&
                !actor.transfer &&
                !actor.boarding &&
                Math.abs(actor.x - enemy.x) <= 1 &&
                Math.abs(baseY(actor) - baseY(enemy)) <= 1,
        );
        if (!victim) continue;
        if (victim.action === Action.BLOCK) sim.markBlocker(victim, false);
        knockAway(sim, victim);
        const travel = enemy.travel;
        change(enemy, PUNCHES[Math.floor(Math.random() * PUNCHES.length)]);
        enemy.travel = travel;
    }
}

export function checkSwitches(sim, actor) {
    for (const pad of sim.pads) {
        if (pad.releaseLinks || pad.enabled === false || pad.pressed || !inside(actor, pad))
            continue;
        pad.pressed = true;
        pad.pressedAt = sim.elapsed;
        activate(sim, pad.links);
    }
    for (const lever of sim.levers) {
        const { direction } = actor;
        if (
            lever.enabled === false ||
            direction === lever.direction ||
            sim.elapsed < lever.readyAt ||
            !inside(actor, lever)
        )
            continue;
        lever.direction = direction;
        sim.sound?.("lever", lever.position);
        lever.readyAt = sim.elapsed + lever.duration;
        activate(sim, direction > 0 ? lever.rightLinks : lever.leftLinks);
    }
}

// 00432e1f collects victims together and starts the attack clip only once per group.
export function checkTraps(sim) {
    for (const trap of sim.traps) {
        if (trap.enabled === false || sim.elapsed < trap.readyAt) continue;
        for (const actor of sim.lemmings) {
            if (
                actor.removed ||
                actor.boarding ||
                actor.transfer ||
                actor.action === Action.DROWN ||
                actor.action === Action.EXPLODE
            )
                continue;
            // 00430c7c tests all three coordinates, including both endpoints.
            const y = baseY(actor);
            if (
                !trap.boxes.some(
                    ({ left, right, bottom, top, inner, outer }) =>
                        actor.x >= left &&
                        actor.x <= right &&
                        y >= bottom &&
                        y <= top &&
                        actor.depth >= inner &&
                        actor.depth <= outer,
                )
            )
                continue;
            if (actor.action === Action.BLOCK) sim.markBlocker(actor, false);
            if (trap.attackSound) sim.sound?.(trap.attackSound, trap.motion ?? trap.position);
            if (trap.shatters) impact(sim, actor, "trap");
            else actor.removed = true;
            trap.readyAt = sim.elapsed + trap.duration;
            if (!trap.group) break;
        }
    }
}

// 004270bc moves the gate radially over one third of a second. Only the completed
// movement changes the collision grid (00427534 / 004275b4).
export function advanceGates(sim, dt) {
    for (const gate of sim.gates) {
        if (sim.elapsed + 1e-9 >= gate.closeAt) {
            gate.closeAt = Infinity;
            sim.sound?.("rumble", gate.soundOrigin);
            gate.target = 1;
            sim.terrainRevision++;
            continue;
        }
        if (gate.position === gate.target) continue;
        const distance = gate.target - gate.position;
        const delta = GATE_SPEED * dt;
        if (distance > 0 && dt > 0) {
            for (const actor of sim.lemmings) {
                if (actor.removed || actor.boarding || actor.transfer || !inside(actor, gate))
                    continue;
                if (actor.action === Action.BLOCK) sim.markBlocker(actor, false);
                knockAway(sim, actor);
            }
        }
        if (Math.abs(distance) > delta + 1e-9) {
            gate.position += Math.sign(distance) * delta;
            continue;
        }
        gate.position = gate.target;
        gate.open = gate.target === 0;
        const flags = GATE | STEEL | SOLID;
        for (let y = gate.bottom; y < gate.top; y++)
            for (let x = gate.left; x < gate.right; x++) {
                const index = y * COLUMNS + x;
                if (gate.open) sim.cells[index] &= ~flags;
                else sim.cells[index] |= flags;
            }
        sim.terrainRevision++;
    }
}

// 00423838 counts actors crossing the entrance plane, including reverse crossings.
// Leave the gate open until the last counted lemming can clear the opposite edge.
export function countCrossings(sim, actor, walkSpeed, fallSpeed) {
    for (const gate of sim.gates) {
        if (!gate.mode || gate.target || gate.closeAt !== Infinity) continue;
        const { x, direction, gravity, action } = actor;
        const y = baseY(actor);
        const horizontal = gate.mode === 2;
        if (horizontal) {
            if (
                action !== Action.WALK ||
                y < gate.bottom ||
                y >= gate.top ||
                x !== (direction === 1 ? gate.left : gate.right - 1)
            )
                continue;
        } else {
            if (
                ![Action.FALL, Action.OPEN, Action.FLOAT].includes(action) ||
                x < gate.left ||
                x >= gate.right ||
                y !== (gravity === 1 ? gate.top - 1 : gate.bottom)
            )
                continue;
        }
        const sign = horizontal ? direction : -gravity;
        gate.passed += gate.direction === -sign ? -1 : 1;
        if (gate.passed >= gate.limit) {
            const distance = horizontal
                ? direction === 1
                    ? gate.right - x
                    : x - gate.left
                : gravity === 1
                  ? y - gate.bottom
                  : gate.top - y;
            gate.closeAt = sim.elapsed + (distance + 0.2) / (horizontal ? walkSpeed : fallSpeed);
        }
    }
}
