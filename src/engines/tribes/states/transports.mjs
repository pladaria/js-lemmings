import { LemmingState } from "../lemming-states.mjs";
import { advanceBallistics, correctFallDistance, traceBallistics } from "../physics/ballistics.mjs";
import { resolveLaunchedFootContact } from "./airborne.mjs";

/** L2:3d29/3d5a. The last sprite parts are independent of the static pipe sections. */
export function initializeTransport(object) {
    const grab = object.type === 7;
    object.transport = {
        busy: false,
        delay: 0,
        part: object.parts.at(grab ? -2 : -1),
        exitX: object.parts.at(grab ? -3 : -2).x - (grab ? 48 : 28),
        minimumX: object.parts[0].x + (grab ? 16 : 12),
        exitY: object.parts[0].y + (grab ? 16 : 12),
        exhaust: null,
    };
}

/** L2:3bcd..3c76. Holding a pipe's arrows moves its mouth by one pixel per presentation. */
export function adjustTransport(object, action) {
    if (![0, 1, 3, 4].includes(action)) return false;
    const transport = object.transport;
    if (!transport) return false;
    const direction = action === 0 || action === 3 ? -1 : 1;
    const limit = direction < 0 ? transport.minimumX : transport.exitX;
    if (transport.part.x === limit) return false;
    transport.part.x += direction;
    const grab = action >= 3;
    if (grab) object.parts.at(-1).x += direction;
    for (let index = 1; index < object.parts.length - (grab ? 3 : 2); index++) {
        const part = object.parts[index];
        part.frame = (part.frame + direction) & 7;
        part.dirty = true;
    }
    return true;
}

/** PROCESS:04f1/0524. Capture requires the exact pipe coordinate and an idle mechanism. */
export function catchTransport(simulation, lemming, object, grab) {
    if (
        lemming.state === (grab ? LemmingState.GRABBED : LemmingState.SUCTION_TRANSPORT) ||
        (lemming.stateId >= 67 && lemming.stateId <= 77)
    )
        return;
    const transport = object.transport;
    if (transport.busy || lemming.x !== transport.part.x + (grab ? 24 : 8)) return;
    if (grab) lemming.x--;
    transport.busy = true;
    transport.delay = grab ? 52 : 46;
    simulation.enter(lemming, grab ? LemmingState.GRABBED : LemmingState.SUCTION_TRANSPORT, {
        object,
    });
}

/** L2:3ece/3f10. A delay tick never advances the transport sprite, including the final tick. */
export function updateTransport(simulation, object, grab) {
    const transport = object.transport;
    transport.exhaust = null;
    if (!transport.busy) return;
    if (transport.delay !== 0) {
        transport.delay--;
        if (!grab && transport.delay !== 0)
            transport.exhaust = {
                bank: "internal",
                sprite: 21,
                frame: transport.delay & 7,
                x: transport.part.x + 1,
                y: transport.part.y + 14,
            };
        return;
    }
    if (simulation.paused) return;
    const part = grab ? object.parts.at(-1) : transport.part;
    if (++part.frame >= simulation.partAnimationLength(part)) {
        part.frame = 0;
        transport.busy = false;
    }
}

/** PROCESS:3d87. The lemming waits inside the pipe until its mouth reaches frame five. */
export function travelSuction(simulation, lemming) {
    const frame = lemming.animation.frame;
    if (frame < 44) {
        lemming.animation.frame++;
        return placeInTransport(simulation, lemming, false);
    }
    if (frame === 44) {
        lemming.animation.hidden = true;
        if (lemming.interaction.object.transport.part.frame !== 5)
            return placeInTransport(simulation, lemming, false);
        lemming.interaction.object = null;
        lemming.animation.frame = 45;
        lemming.animation.hidden = false;
        lemming.y -= 11;
        lemming.x += 2;
        fixedReleaseImpulse(lemming, 8);
        simulation.audio.playEffect(1);
        return;
    }
    const target = advanceBallistics(lemming, simulation.tables.gravityDelays);
    const hit = traceBallistics(simulation.terrain, lemming.x, lemming.y, target);
    if (hit.kind === "clear") {
        lemming.x = target.x;
        lemming.y = target.y;
        if (frame === 45) {
            if (lemming.motion.vy < 0) lemming.animation.frame = 46;
        } else if (++lemming.animation.frame === 53)
            simulation.enter(lemming, LemmingState.LAUNCHED);
        return;
    }
    correctFallDistance(lemming, target.y, hit.y);
    if (hit.kind === "head") {
        Object.assign(lemming, hit.lastFree);
        lemming.motion.vx = lemming.motion.vy = 0;
        return simulation.enter(lemming, LemmingState.LAUNCHED);
    }
    simulation.enter(lemming, LemmingState.LAUNCHED);
    Object.assign(lemming, { x: hit.x, y: hit.y });
    resolveLaunchedFootContact(simulation, lemming, hit);
}

/** PROCESS:3f11. A grabber follows its stored pickup/release path, then throws to the left. */
export function travelGrabber(simulation, lemming) {
    lemming.animation.frame++;
    placeInTransport(simulation, lemming, true);
    if (lemming.animation.frame !== 57) return;
    simulation.enter(lemming, LemmingState.LAUNCHED);
    fixedReleaseImpulse(lemming, -8);
    simulation.audio.playEffect(1);
}

function fixedReleaseImpulse(lemming, vx) {
    Object.assign(lemming.motion, { vx, vy: -6, dragTicks: 7, gravityTicks: 7 });
}

function placeInTransport(simulation, lemming, grab) {
    const part = lemming.interaction.object.transport.part;
    const [dx, dy] = (grab ? simulation.tables.grabberOffsets : simulation.tables.suctionOffsets)[
        lemming.animation.frame
    ];
    lemming.x = part.x + 8 + dx;
    lemming.y = part.y + (grab ? 12 - dy : 24 + dy);
}
