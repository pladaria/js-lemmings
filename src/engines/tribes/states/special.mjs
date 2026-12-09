import { LemmingState } from "../lemming-states.mjs";
/** PROCESS:3b67. A lemming trapped between walls searches upward for an empty foot position. */
export function leaveTightSpace(simulation, lemming) {
    lemming.animation.frame = (lemming.animation.frame + 1) & 7;
    lemming.y--;
    if (!simulation.terrain.has(lemming.x, lemming.y)) {
        lemming.y++;
        simulation.enter(lemming, LemmingState.WALKING);
    }
}

/** PROCESS:381a. A blocker loses its field only after changing back to walking. */
export function blockLemmings(simulation, lemming) {
    lemming.animation.frame = (lemming.animation.frame + 1) & 15;
    if (!simulation.terrain.has(lemming.x, lemming.y)) {
        simulation.enter(lemming, LemmingState.WALKING);
        simulation.rebuildBlockerFields();
    }
}

/** PROCESS:3beb. The original climbing-over state still checks support every update. */
export function climbOverLedge(simulation, lemming) {
    if (!simulation.terrain.has(lemming.x, lemming.y))
        return simulation.enter(lemming, LemmingState.FALLING);
    if (++lemming.animation.frame >= 8) simulation.enter(lemming, LemmingState.WALKING);
}

/** PROCESS:5fcc. Classic explosions cut on frame 15 and retain their visual tail until frame 69. */
export function explodeClassic(simulation, lemming) {
    let frame = lemming.animation.frame;
    if (frame < 15) {
        lemming.animation.frame++;
        for (let step = 0; step < 3 && !simulation.terrain.has(lemming.x, lemming.y); step++)
            lemming.y++;
        return;
    }
    if (frame === 15) {
        simulation.removeMaskedTerrain(8, 0, lemming.x - 8, lemming.y - 14);
        simulation.audio.playEffect(9);
    }
    lemming.animation.hidden = true;
    if (++frame >= 69) return simulation.remove(lemming);
    lemming.animation.frame = frame;
}

/** PROCESS:3b98. Drowning is a 16-frame motion along the water cells, not a stationary death. */
export function drownLemming(simulation, lemming) {
    if (++lemming.animation.frame >= 16) return simulation.remove(lemming);
    const nextX = lemming.x + lemming.direction;
    if (simulation.pureCollision(nextX + 4 * lemming.direction, lemming.y) === "water")
        lemming.x = nextX;
    else lemming.direction = -lemming.direction;
}

export function finishExitAnimation(simulation, lemming) {
    if (++lemming.animation.frame === simulation.animationLength(lemming)) {
        simulation.remove(lemming);
        simulation.saved++;
    }
}

export function finishDeathAnimation(simulation, lemming) {
    if (++lemming.animation.frame === simulation.animationLength(lemming))
        simulation.remove(lemming);
}
