import { LemmingState } from "../lemming-states.mjs";
import {
    advanceBallistics,
    correctFallDistance,
    launchLemming,
    traceBallistics,
} from "../physics/ballistics.mjs";

const clamp = (value, limit) => Math.max(-limit, Math.min(limit, value));
const integer = (value) => Math.trunc(value / 16);
const commit = (lemming, point) => {
    lemming.x = point.x;
    lemming.y = point.y;
};

/** PROCESS:6984. Follow a terrain column with the original eleven-pixel slope probe. */
function followSlope(terrain, x, y, direction) {
    x += direction;
    if (terrain.has(x, y)) {
        for (let rise = 1; rise <= 10; rise++)
            if (!terrain.has(x, y - rise)) return { x, y: y - rise, slope: -rise };
        return { x, y: y - 11, slope: -11 };
    }
    for (let drop = 1; drop <= 11; drop++)
        if (terrain.has(x, y + drop)) return { x, y: y + drop - 1, slope: drop - 1 };
    return { x, y: y + 11, slope: 11 };
}

/** PROCESS:5867/69c9. Four recent column slopes determine walls and takeoff. */
function slopeResponse(rolling, speed, verticalSpeed) {
    const count = Math.max(1, speed - 1);
    if (rolling.slopes.slice(0, count).some((slope) => verticalSpeed - 5 > slope)) return "wall";
    const recent = rolling.slopes[0] + rolling.slopes[1];
    const previous = rolling.slopes[2] + rolling.slopes[3] + (speed < 4 ? 2 : 1);
    return recent > previous ? "drop" : "ground";
}

/** PROCESS:5534/65d7. Roller and skier acceleration differs on flat and rising ground. */
export function rollOnTerrain(simulation, lemming) {
    const ski = lemming.state === LemmingState.SKIING;
    const rolling = lemming.rolling;
    rolling.vx = clamp(rolling.vx, 80);
    rolling.vy = clamp(rolling.vy, 80);
    const speed = Math.abs(integer(rolling.vx));
    const verticalSpeed = integer(rolling.vy);
    let point = { x: lemming.x, y: lemming.y - 1 };
    const initialY = point.y;
    for (let step = 0; step < Math.max(1, speed); step++) {
        const previous = point;
        point = followSlope(simulation.terrain, point.x, point.y, lemming.direction);
        rolling.slopes.unshift(point.slope);
        rolling.slopes.pop();
        const response = slopeResponse(rolling, speed, verticalSpeed);
        if (response === "wall") {
            commit(lemming, previous);
            if (speed >= (ski ? 3 : 4)) {
                lemming.y++;
                return simulation.enter(lemming, LemmingState.STUNNED);
            }
            rolling.slopes.fill(0);
            lemming.direction = -lemming.direction;
            rolling.vx = -rolling.vx;
            rolling.vy = -rolling.vy || 0;
            return finishGroundPose(simulation, lemming, ski);
        }
        if (response === "drop") {
            commit(lemming, previous);
            return leaveSlope(simulation, lemming, ski, speed - 1 - step);
        }
        if (simulation.pureCollision(point.x, point.y + 1) === "exit") {
            commit(lemming, { x: point.x, y: point.y + 1 });
            return simulation.enter(lemming, LemmingState.EXITING);
        }
    }
    commit(lemming, point);
    const rise = clamp(point.y - initialY, 5);
    rolling.vy = rise * 16;
    if (ski ? rise !== 0 : rise !== 0 && rise !== -1) {
        const acceleration = rise < 0 ? rise + (ski ? 1 : 2) : rise;
        rolling.vx += acceleration * lemming.direction;
    } else {
        const target = (ski ? 32 : 48) * lemming.direction;
        const adjustment = ski || Math.abs(rolling.vx) > 48 ? 1 : 2;
        rolling.vx += Math.sign(target - rolling.vx) * adjustment;
    }
    if (Math.abs(integer(rolling.vx)) < 2) {
        lemming.y++;
        return simulation.enter(lemming, LemmingState.WALKING);
    }
    rolling.vx = clamp(rolling.vx, 80);
    rolling.vy = clamp(rolling.vy, 80);
    finishGroundPose(simulation, lemming, ski);
}

function finishGroundPose(simulation, lemming, ski) {
    if (ski) chooseSkiPose(lemming);
    else chooseRollerPose(simulation, lemming, true);
    lemming.y++;
    if (ski) {
        const speed = Math.abs(integer(lemming.rolling.vx));
        const rise = integer(lemming.rolling.vy);
        lemming.rolling.lean = simulation.tables.skiLean[(rise + 5) * 6 + speed];
    }
    lemming.rolling.normalized = false;
}

function leaveSlope(simulation, lemming, ski, remainingSteps) {
    const rolling = lemming.rolling;
    const vx = integer(rolling.vx);
    const vy = integer(rolling.vy);
    launchLemming(
        lemming,
        clamp(remainingSteps * lemming.direction, 5),
        0,
        simulation.tables.gravityDelays,
    );
    if (!rolling.normalized) {
        rolling.normalized = true;
        lemming.y--;
    }
    moveRollingAirborne(simulation, lemming, ski);
    lemming.motion.vx = Math.abs(vx) * lemming.direction;
    lemming.motion.vy = vy;
    simulation.enter(lemming, ski ? LemmingState.SKI_AIRBORNE : LemmingState.ROLLER_AIRBORNE);
    if (!ski) {
        chooseRollerPose(simulation, lemming, false);
        lemming.y++;
        rolling.normalized = false;
    }
}

/** PROCESS:56e2/678a. Airborne rolling retains the equipment until a wall or a hard landing. */
export function moveRollingAirborne(simulation, lemming, skiing) {
    const ski = skiing ?? lemming.state === LemmingState.SKI_AIRBORNE;
    const target = advanceBallistics(lemming, simulation.tables.gravityDelays);
    const hit = traceBallistics(simulation.terrain, lemming.x, lemming.y - 1, target);
    if (hit.kind === "clear") {
        commit(lemming, hit);
        return finishAirPose(simulation, lemming, ski);
    }
    correctFallDistance(lemming, target.y, hit.y);
    if (hit.kind === "head") {
        commit(lemming, hit.lastFree);
        lemming.motion.vx = 0;
        lemming.motion.vy = ski ? Math.max(0, lemming.motion.vy) >> 1 : 0;
        return simulation.enter(lemming, LemmingState.LAUNCHED);
    }
    const { terrain } = simulation;
    const wall =
        terrain.has(hit.x, hit.y - 1) &&
        terrain.has(hit.x, hit.y - 2) &&
        !terrain.has(hit.x - lemming.direction, hit.y - 1) &&
        !terrain.has(hit.x - lemming.direction, hit.y);
    if (wall) {
        commit(lemming, { x: hit.x - lemming.direction, y: hit.y });
        lemming.direction = -lemming.direction;
        lemming.motion.vx =
            lemming.direction > 0 ? -(lemming.motion.vx >> 1) : -lemming.motion.vx >> 1;
        return finishAirPose(simulation, lemming, ski);
    }
    commit(lemming, hit.lastFree);
    if (lemming.fall.distance > 99) {
        lemming.y++;
        return simulation.enter(lemming, LemmingState.SPLATTING);
    }
    const rolling = lemming.rolling;
    const vx = (lemming.motion.vx + lemming.direction) * 16;
    // The temporary ground probe is used only to establish normalization and clear slope history.
    if (!rolling.normalized) rolling.slopes.fill(0);
    rolling.vx = ski ? Math.abs(vx) * lemming.direction : vx;
    rolling.vy = 0;
    rolling.normalized = true;
    lemming.y += ski ? 2 : 1;
    simulation.enter(lemming, ski ? LemmingState.SKIING : LemmingState.ROLLING);
}

function finishAirPose(simulation, lemming, ski) {
    if (ski) {
        lemming.animation.frame = 16 + (Math.max(3, Math.abs(lemming.motion.vx)) - 3) * 3;
        lemming.rolling.lean = 5;
    } else chooseRollerPose(simulation, lemming, false);
    lemming.y++;
    lemming.rolling.normalized = false;
}

function chooseRollerPose(simulation, lemming, grounded) {
    if (grounded && lemming.animation.frame <= 2) {
        lemming.animation.frame++;
        return;
    }
    const speed = grounded
        ? Math.max(Math.abs(integer(lemming.rolling.vx)), Math.abs(integer(lemming.rolling.vy)))
        : Math.max(Math.abs(lemming.motion.vx), Math.abs(lemming.motion.vy));
    let frame = lemming.animation.frame + simulation.tables.rollerPoseSpeed[speed];
    if (frame >= 19) frame -= 16;
    lemming.animation.frame = frame;
}

function chooseSkiPose(lemming) {
    const rolling = lemming.rolling;
    let speed = Math.abs(integer(rolling.vx));
    if (speed < 3 && rolling.poseBias === 0) {
        lemming.animation.frame = (lemming.animation.frame + 1) & 15;
        return;
    }
    if (speed < 3) {
        rolling.poseBias = 0;
        speed = 3;
    }
    const base = (speed - 3) * 3 + 17;
    if (rolling.poseBias !== 0) {
        lemming.animation.frame = base + rolling.poseBias;
        rolling.poseBias = 0;
    } else {
        const rise = integer(rolling.vy);
        rolling.poseBias = rise >= 1 ? -1 : rise <= -1 ? 1 : 0;
        lemming.animation.frame = base + rolling.poseBias;
    }
}
