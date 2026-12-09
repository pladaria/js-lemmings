import { LemmingState } from "../lemming-states.mjs";
/** PROCESS:4b95. Shore probes are four pixels ahead of the swimming step. */
export function swimLemming(simulation, lemming) {
    lemming.animation.frame = (lemming.animation.frame + 1) & 15;
    const x = lemming.x + lemming.direction;
    const probeX = x + 4 * lemming.direction;
    if (simulation.pureCollision(probeX, lemming.y) === "water") {
        if (!simulation.terrain.has(probeX, lemming.y - 1)) {
            lemming.x = x;
            return;
        }
        lemming.x = probeX;
        lemming.y--;
        lemming.swimming.shortExit = true;
        return simulation.enter(lemming, LemmingState.LEAVING_WATER);
    }
    lemming.x = probeX;
    if (!simulation.terrain.has(probeX, lemming.y - 9)) {
        lemming.y -= 9;
        lemming.swimming.shortExit = false;
        return simulation.enter(lemming, LemmingState.LEAVING_WATER);
    }
    if (lemming.abilities.rockClimber) return simulation.enter(lemming, LemmingState.ROCK_CLIMBING);
    if (lemming.abilities.climber) return simulation.enter(lemming, LemmingState.CLIMBING);
    // The original subtracts four here regardless of the swimming direction.
    lemming.x -= 4;
    lemming.direction = -lemming.direction;
}

/** PROCESS:3c39. Small obstacles use only the first three frames of the shore animation. */
export function leaveWater(simulation, lemming) {
    const frame = ++lemming.animation.frame;
    if (frame >= 13 || (lemming.swimming.shortExit && frame === 3))
        return simulation.enter(lemming, LemmingState.WALKING);
    lemming.animation.offsetY =
        simulation.tables.swimExitOffsets[frame - 1] - (lemming.swimming.shortExit ? 8 : 0);
}

/** PROCESS:4c58. Open the kayak, paddle two pixels, then fold it before leaving the water. */
export function paddleKayak(simulation, lemming) {
    const ahead = lemming.direction > 0 ? 4 : -5;
    if (!lemming.kayak.closing) {
        let frame = lemming.animation.frame + 1;
        if (frame < 24) {
            lemming.animation.frame = frame;
            return;
        }
        if (frame >= 40) frame = 24;
        lemming.animation.frame = frame;
        let x = lemming.x;
        for (let step = 0; step < 2; step++) {
            x += lemming.direction;
            const water = simulation.pureCollision(x + ahead, lemming.y) === "water";
            if (!water || simulation.terrain.has(x + ahead, lemming.y - 1)) {
                lemming.swimming.shortExit = water;
                lemming.kayak.closing = true;
                lemming.animation.frame = 24;
                lemming.x = x;
                return paddleKayak(simulation, lemming);
            }
        }
        lemming.x = x;
        return;
    }
    if (lemming.animation.frame > 0) {
        lemming.animation.frame--;
        return;
    }
    if (lemming.swimming.shortExit) {
        lemming.x += 4 * lemming.direction;
        lemming.y--;
        return simulation.enter(lemming, LemmingState.LEAVING_WATER);
    }
    lemming.x += ahead;
    if (!simulation.terrain.has(lemming.x, lemming.y - 9)) {
        lemming.y -= 9;
        return simulation.enter(lemming, LemmingState.LEAVING_WATER);
    }
    if (lemming.abilities.rockClimber) return simulation.enter(lemming, LemmingState.ROCK_CLIMBING);
    if (lemming.abilities.climber) return simulation.enter(lemming, LemmingState.CLIMBING);
    lemming.x -= ahead;
    simulation.enter(
        lemming,
        lemming.abilities.swimmer ? LemmingState.SWIMMING : LemmingState.DROWNING,
    );
}
