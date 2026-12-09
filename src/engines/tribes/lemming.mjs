import { LemmingState } from "./lemming-states.mjs";
/** Simulation data, with positions at the lemming's feet in the original map coordinates. */
export class TribesLemming {
    constructor(id, x, y, direction = 1) {
        this.id = id;
        this.x = x;
        this.y = y;
        this.direction = direction;
        this.active = true;
        this.state = null;
        this.stateId = null;
        this.abilities = {
            climber: false,
            rockClimber: false,
            floater: false,
            parachuter: false,
            runner: false,
            slider: false,
            swimmer: false,
            skater: false,
        };
        this.animation = {
            sprite: 0,
            frame: 0,
            directionFrames: 0,
            offsetX: 0,
            offsetY: 0,
            width: 16,
            height: 10,
            hidden: false,
        };
        this.walking = { turnedLastTick: false };
        this.fall = { distance: 0, cycle: 0 };
        this.motion = { vx: 0, vy: 0, dragTicks: 0, gravityTicks: 0 };
        this.jump = { pose: -1 };
        this.hop = { pose: -1 };
        this.building = { bricksLeft: 0 };
        this.recovery = { loopsLeft: 1 };
        this.swimming = { shortExit: false };
        this.wall = { previousStep: 0, releaseLoops: 2 };
        this.ice = { loopsLeft: 2, entryDirection: direction, cycle: -1 };
        this.shimmy = { pose: -1, reachSteps: -1, anchorX: x, anchorY: y - 10 };
        this.interaction = { object: null };
        this.teleport = { destination: null, arriving: false, previousState: null };
        this.flight = { vx: 0, vy: 0, angle: 0, liftTicks: 8, fuel: 150, cycle: 0 };
        this.attachment = null;
        this.diving = { pose: 0 };
        this.flame = { cycle: 0 };
        this.laser = { cycle: 0, previousLength: -1, beam: null };
        this.magnetic = { orientation: 0, stuckTicks: 0, lastX: 0, lastY: 0 };
        this.weapon = { projectile: null, running: false, loopsLeft: 3, motion: 1 };
        this.archer = { phase: "opening", recoveryTicks: 10, attemptsLeft: 6 };
        this.filling = { system: null };
        this.kayak = { closing: false };
        this.surfing = { idleTicksLeft: 45 };
        this.rolling = {
            vx: 0,
            vy: 0,
            slopes: [0, 0, 0, 0],
            poseBias: 0,
            lean: 0,
            normalized: false,
        };
        this.pole = {
            phase: 0,
            x,
            y,
            path: 0,
            length: 0,
            blocked: false,
            contactedPixels: 0,
            pixels: [],
        };
        this.superLemming = { controller: null };
        this.roper = {
            mode: "opening",
            attemptsLeft: 6,
            firedDirection: direction,
            projectile: null,
        };
        this.bomb = { ticksLeft: null };
        this.chain = null;
    }
}

/** PROCESS/VGA test the same permanent-ability set for cursor priority and alternate colors. */
export function hasPermanentSkill(lemming) {
    return Object.values(lemming.abilities).some(Boolean);
}

/**
 * A blocked jump uses retained action values (PROCESS:7eba), rather than a fresh impulse.
 * Preserve that explicit transition quirk while keeping action counters and motion semantic.
 */
export function retainActionMomentum(lemming) {
    const { state, motion } = lemming;
    if ([LemmingState.BUILDING, LemmingState.STACKING, LemmingState.PLATFORMING].includes(state))
        motion.vx = lemming.building.bricksLeft;
    else if (state === LemmingState.FLOATING) motion.vx = lemming.fall.cycle * 2;
    else if (
        [
            LemmingState.BALLOONING,
            LemmingState.FLYING_CARPET,
            LemmingState.JETPACKING,
            LemmingState.TWISTING,
            LemmingState.FLYING_ICARUS,
            LemmingState.PARACHUTING,
            LemmingState.HANG_GLIDING,
        ].includes(state)
    ) {
        motion.vx = lemming.flight.vx;
        motion.vy = lemming.flight.vy;
        motion.dragTicks = lemming.flight.angle & 255;
        motion.gravityTicks = lemming.flight.angle >> 8;
    } else if (state === LemmingState.WALKING || state === LemmingState.RUNNING) {
        // Turning replaces only the low byte, including after a leftward airborne velocity.
        motion.vx = Math.floor(motion.vx / 256) * 256 + Number(lemming.walking.turnedLastTick);
    } else if (state === LemmingState.STUNNED)
        motion.vx = Math.floor(motion.vx / 256) * 256 + lemming.recovery.loopsLeft;
}
