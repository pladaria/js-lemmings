import { LemmingState } from "../lemming-states.mjs";
import {
    advanceBallistics,
    correctFallDistance,
    launchLemming,
    traceBallistics,
} from "../physics/ballistics.mjs";
import { probeWalkingGround } from "./ground.mjs";

/** PROCESS:4f11. A jumping actor traces from one pixel above its previous foot position. */
export function jumpLemming(simulation, lemming) {
    const poses = lemming.abilities.runner
        ? simulation.tables.runningJumpPoses
        : simulation.tables.jumpPoses;
    lemming.jump.pose = Math.min(lemming.jump.pose + 1, poses.length - 1);
    lemming.animation.frame = poses[lemming.jump.pose];
    advanceJumpingBody(simulation, lemming);
}

/** Jumpers and shimmiers share the takeoff trajectory and foot collision responses. */
export function advanceJumpingBody(simulation, lemming, onCeiling) {
    const target = advanceBallistics(lemming, simulation.tables.gravityDelays);
    const hit = traceBallistics(simulation.terrain, lemming.x, lemming.y - 1, target);
    if (hit.kind === "clear") {
        commitPosition(lemming, hit);
        if (lemming.fall.distance <= 39) simulation.catchNearbyChain(lemming);
        else simulation.enter(lemming, LemmingState.LAUNCHED);
        return;
    }
    correctFallDistance(lemming, target.y, hit.y);
    if (hit.kind === "head") {
        if (onCeiling) return onCeiling(hit);
        commitPosition(lemming, hit.lastFree);
        lemming.motion.vx = lemming.motion.vy = 0;
        return simulation.enter(lemming, LemmingState.LAUNCHED);
    }
    const landing = findLanding(simulation.terrain, lemming, hit);
    if (landing) {
        commitPosition(lemming, landing);
        return landLemming(simulation, lemming, 64);
    }
    commitPosition(lemming, hit);
    if (attachToWall(simulation, lemming)) return;
    lemming.x -= lemming.direction;
    lemming.direction = -lemming.direction;
    reflectHorizontalVelocity(lemming, 2);
}

/** PROCESS:7488. Forced airborne motion bounces differently and always stuns on landing. */
export function moveLaunchedLemming(simulation, lemming) {
    lemming.animation.frame = (lemming.animation.frame + 1) & 7;
    const target = advanceBallistics(lemming, simulation.tables.gravityDelays);
    const hit = traceBallistics(simulation.terrain, lemming.x, lemming.y, target);
    commitPosition(lemming, hit);
    if (hit.kind === "clear") {
        if (lemming.motion.vy >= 0 && Math.abs(lemming.motion.vx) < 2) {
            // This state gives the floater priority, opposite to normal free fall.
            if (lemming.abilities.floater) simulation.enter(lemming, LemmingState.FLOATING);
            else if (lemming.abilities.parachuter)
                simulation.enter(lemming, LemmingState.PARACHUTING);
        }
        return;
    }
    correctFallDistance(lemming, target.y, hit.y);
    if (hit.kind === "head") {
        // PROCESS:74af restores the last free point only after horizontal travel is complete.
        if (hit.lastFree.x === target.x) {
            commitPosition(lemming, hit.lastFree);
            if (hit.lastFree.y + 1 === target.y) {
                lemming.y++;
                return simulation.enter(lemming, LemmingState.FALLING);
            }
        }
        lemming.motion.vx = lemming.motion.vy = 0;
        return;
    }
    resolveLaunchedFootContact(simulation, lemming, hit);
}

/** PROCESS:7503 is shared by ordinary launches and the suction transport's release. */
export function resolveLaunchedFootContact(simulation, lemming, hit) {
    const landing = findLanding(simulation.terrain, lemming, hit);
    if (landing) {
        commitPosition(lemming, landing);
        return landLemming(simulation, lemming, -1);
    }
    lemming.x -= lemming.direction;
    lemming.motion.vy = Math.floor(lemming.motion.vy / 2);
    lemming.direction = -lemming.direction;
    reflectHorizontalVelocity(lemming, 4);
}

/** PROCESS:53dc. Ground contact has three anticipation frames before the next hop. */
export function prepareHop(simulation, lemming) {
    if (!simulation.terrain.has(lemming.x, lemming.y))
        return simulation.enter(lemming, LemmingState.FALLING);
    if (++lemming.animation.frame >= 3) simulation.enter(lemming, LemmingState.HOP_AIRBORNE);
}

/** PROCESS:5414. A hopper repeats its takeoff after a safe landing, retaining its skill. */
export function hopLemming(simulation, lemming) {
    const poses = simulation.tables.hopPoses;
    lemming.hop.pose = Math.min(lemming.hop.pose + 1, poses.length - 1);
    lemming.animation.frame = poses[lemming.hop.pose];
    const target = advanceBallistics(lemming, simulation.tables.gravityDelays);
    const hit = traceBallistics(simulation.terrain, lemming.x, lemming.y, target);
    if (hit.kind === "clear") {
        commitPosition(lemming, hit);
        if (lemming.fall.distance <= 39) simulation.catchNearbyChain(lemming);
        else simulation.enter(lemming, LemmingState.LAUNCHED);
        return;
    }
    correctFallDistance(lemming, target.y, hit.y);
    if (hit.kind === "head") {
        commitPosition(lemming, hit.lastFree);
        lemming.motion.vx = lemming.motion.vy = 0;
        return simulation.enter(lemming, LemmingState.LAUNCHED);
    }
    // Unlike jumping/launching, a blocked pixel behind the head keeps this collision position.
    const landing = findLanding(simulation.terrain, lemming, hit, hit);
    commitPosition(lemming, landing ?? hit);
    if (landing)
        return simulation.enter(
            lemming,
            lemming.fall.distance <= 99 ? LemmingState.HOPPING : LemmingState.SPLATTING,
        );
    if (attachToWall(simulation, lemming)) return;
    lemming.x -= lemming.direction;
    lemming.motion.vy = Math.floor(lemming.motion.vy / 2);
    lemming.direction = -lemming.direction;
    reflectHorizontalVelocity(lemming, 4);
}

/** PROCESS:5059. Check object collisions between the two one-pixel running steps. */
export function runLemming(simulation, lemming) {
    lemming.animation.frame = (lemming.animation.frame + 1) & 7;
    for (let step = 0; step < 2; step++) {
        const ground = probeWalkingGround(
            simulation.terrain,
            lemming.x,
            lemming.y,
            lemming.direction,
        );
        commitPosition(lemming, ground);
        if (ground.kind === "wall") {
            if (lemming.abilities.rockClimber)
                return simulation.enter(lemming, LemmingState.ROCK_CLIMBING);
            if (lemming.abilities.climber) return simulation.enter(lemming, LemmingState.CLIMBING);
            if (lemming.walking.turnedLastTick)
                return simulation.enter(lemming, LemmingState.STUCK);
            lemming.direction = -lemming.direction;
            lemming.walking.turnedLastTick = true;
            return;
        }
        if (ground.kind === "drop") {
            if (lemming.abilities.slider) return simulation.enter(lemming, LemmingState.SLIDING);
            simulation.enter(lemming, LemmingState.JUMPING);
            lemming.y -= 4;
            lemming.animation.frame = 1;
            lemming.jump.pose = 4;
            lemming.x += lemming.direction;
            launchLemming(lemming, lemming.direction * 2, 0, simulation.tables.gravityDelays);
            return;
        }
        if (step === 0) {
            simulation.checkCollisions(lemming);
            if (!lemming.active || lemming.state !== LemmingState.RUNNING) return;
        } else lemming.walking.turnedLastTick = false;
    }
}

function commitPosition(lemming, point) {
    lemming.x = point.x;
    lemming.y = point.y;
}

/** PROCESS:4f93/7503 share clearance tests but take different responses to a wall. */
function findLanding(terrain, lemming, hit, blockedBehindPosition = hit.lastFree) {
    const { x, y } = hit;
    if (!terrain.has(x, y - 1)) return { x, y };
    if (!terrain.has(x, y - 2)) return { x, y: y - 1 };
    if (terrain.has(x - lemming.direction, y - 1)) return blockedBehindPosition;
    if (terrain.has(x - lemming.direction, y)) return { x: x - lemming.direction, y };
    return null;
}

function reflectHorizontalVelocity(lemming, divisor) {
    // Signed rounding follows the new facing, even if an absolute launcher moved the other way.
    const { vx } = lemming.motion;
    const speed = lemming.direction < 0 ? Math.floor(-vx / divisor) : -Math.floor(vx / divisor);
    lemming.motion.vx = speed || 0;
}

function landLemming(simulation, lemming, safeDistance) {
    simulation.enter(
        lemming,
        lemming.fall.distance <= safeDistance
            ? LemmingState.WALKING
            : lemming.fall.distance <= 99
              ? LemmingState.STUNNED
              : LemmingState.SPLATTING,
    );
}

function attachToWall(simulation, lemming) {
    if (lemming.abilities.rockClimber) simulation.enter(lemming, LemmingState.ROCK_CLIMBING);
    else if (lemming.abilities.climber) simulation.enter(lemming, LemmingState.CLIMBING);
    else if (lemming.abilities.slider) simulation.enter(lemming, LemmingState.SLIDING);
    else return false;
    return true;
}
