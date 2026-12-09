import { LemmingState } from "../lemming-states.mjs";
import { advanceJumpingBody } from "./airborne.mjs";
import { hasVerticalTerrain } from "./walls.mjs";

/** PROCESS:71e3. Take off first, then traverse a ceiling with two ten-frame arm cycles. */
export function shimmyLemming(simulation, lemming) {
    const terrain = simulation.terrain;
    if (lemming.animation.frame < 5) {
        const poses = lemming.abilities.runner
            ? simulation.tables.runningShimmyJumpPoses
            : simulation.tables.shimmyJumpPoses;
        lemming.shimmy.pose = Math.min(lemming.shimmy.pose + 1, poses.length - 1);
        lemming.animation.frame = poses[lemming.shimmy.pose];
        return advanceJumpingBody(simulation, lemming, (hit) => {
            let y = hit.y - 10;
            if (terrain.has(hit.x, y + 1)) y++;
            lemming.shimmy.anchorX = hit.x;
            lemming.shimmy.anchorY = y;
            lemming.x = hit.x;
            lemming.y = y + 10;
            lemming.motion.vx = lemming.motion.vy = 0;
            lemming.animation.offsetY = -9;
            lemming.animation.frame = 15;
        });
    }
    const frame = lemming.animation.frame;
    const phase = frame >= 15 ? frame - 10 : frame;
    if (phase >= 7 && phase <= 10) return advanceAlongCeiling(simulation, lemming, phase === 10);
    if (phase === 11) {
        if (--lemming.shimmy.reachSteps < 0) {
            lemming.y++;
            return resetReach(lemming);
        }
    } else if (phase === 12 || phase === 13) {
        if (--lemming.shimmy.reachSteps < 0) return resetReach(lemming);
        lemming.y--;
    } else if (phase === 14) return resetReach(lemming);
    nextPose(lemming);
}

function advanceAlongCeiling(simulation, lemming, followSlope) {
    const terrain = simulation.terrain;
    let x = lemming.x + lemming.direction;
    if (hasVerticalTerrain(terrain, x, lemming.y, 7)) {
        x -= lemming.direction;
        lemming.x = x;
        if (terrain.has(x, lemming.y)) return simulation.enter(lemming, LemmingState.WALKING);
        lemming.x += lemming.direction;
        return loseCeiling(simulation, lemming);
    }
    if (!followSlope) {
        lemming.x = x;
        if ([7, 8, 9].some((rise) => !terrain.has(x, lemming.y - rise))) nextPose(lemming);
        else loseCeiling(simulation, lemming);
        return;
    }
    if (!terrain.has(x, lemming.y - 9)) {
        const rise = [10, 11, 12].find((height) => terrain.has(x, lemming.y - height));
        if (rise === undefined) {
            lemming.x = x - 4 * lemming.direction;
            if (lemming.abilities.rockClimber || lemming.abilities.climber)
                return simulation.enter(lemming, LemmingState.SHIMMY_TO_WALL);
            lemming.direction = -lemming.direction;
            return simulation.enter(lemming, LemmingState.RELEASING_WALL);
        }
        lemming.shimmy.reachSteps = rise - 9;
    } else if (!terrain.has(x, lemming.y - 8)) lemming.shimmy.reachSteps = 0;
    else if (!terrain.has(x, lemming.y - 7)) {
        lemming.x = x;
        lemming.y += 2;
        return resetReach(lemming);
    } else {
        lemming.x = x;
        return loseCeiling(simulation, lemming);
    }
    lemming.x = x;
    nextPose(lemming);
}

function loseCeiling(simulation, lemming) {
    if (lemming.abilities.slider) return simulation.enter(lemming, LemmingState.SLIDING);
    lemming.x -= 2 * lemming.direction;
    simulation.enter(lemming, LemmingState.RELEASING_WALL);
}

function resetReach(lemming) {
    lemming.shimmy.reachSteps = -1;
    if (lemming.animation.frame < 15) lemming.animation.frame = 4;
    nextPose(lemming);
}

function nextPose(lemming) {
    if (++lemming.animation.frame > 24) lemming.animation.frame = 5;
}

/** PROCESS:3cdf. A climber's final ceiling pose precedes its wall attachment. */
export function shimmyToWall(simulation, lemming) {
    if (!simulation.terrain.has(lemming.x, lemming.y - 9))
        return simulation.enter(lemming, LemmingState.FALLING);
    if (lemming.animation.frame + 1 < 5) {
        lemming.animation.frame++;
        return;
    }
    lemming.direction = -lemming.direction;
    if (lemming.abilities.rockClimber) return simulation.enter(lemming, LemmingState.ROCK_CLIMBING);
    lemming.y--;
    if (lemming.abilities.climber) simulation.enter(lemming, LemmingState.CLIMBING);
}
