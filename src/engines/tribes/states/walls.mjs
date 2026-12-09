import { LemmingState } from "../lemming-states.mjs";
/** PROCESS:7401. Include the starting pixel and each upward probe. */
export function hasVerticalTerrain(terrain, x, y, steps) {
    for (let rise = 0; rise <= steps; rise++) if (terrain.has(x, y - rise)) return true;
    return false;
}

/** PROCESS:7167. The first sliding step probes six pixels, later steps probe two. */
export function slideDownWall(simulation, lemming) {
    const frame = (lemming.animation.frame =
        lemming.animation.frame >= 11 ? 10 : lemming.animation.frame + 1);
    lemming.animation.offsetY = simulation.tables.sliderOffsets[frame];
    if (frame < 9) return;
    const steps = frame === 9 ? 6 : 2;
    let y = lemming.y;
    for (let drop = 0; drop < steps; drop++, y++) {
        if (simulation.terrain.has(lemming.x, y)) {
            lemming.y = y;
            return simulation.enter(lemming, LemmingState.WALKING);
        }
    }
    lemming.y = y;
    if (!simulation.terrain.has(lemming.x - lemming.direction, y - 6)) {
        lemming.x -= lemming.direction;
        lemming.y += 2;
        simulation.enter(lemming, LemmingState.RELEASING_WALL);
    }
}

/** PROCESS:7056. Track successive wall slopes to choose the next climbing pose. */
export function climbRock(simulation, lemming) {
    const frame = (lemming.animation.frame =
        (lemming.animation.frame & 0xf0) | ((lemming.animation.frame + 1) & 15));
    if (frame >= 32 && frame <= 47 ? (frame & 3) !== 3 : (frame & 1) !== 1) return;
    let x = lemming.x;
    let y = lemming.y - 9;
    const direction = lemming.direction;
    const terrain = simulation.terrain;
    let step;
    const wall = terrain.has(x, y);
    const behind = terrain.has(x - direction, y);
    if (behind) {
        x -= direction;
        if (!terrain.has(x - direction, y)) step = 1;
        else {
            x -= direction;
            if (terrain.has(x - direction, y)) return releaseRock(simulation, lemming, x, y);
            step = 2;
        }
    } else if (wall) step = 0;
    else if (!terrain.has(x + direction, y)) {
        lemming.y = y + 1;
        return simulation.enter(lemming, LemmingState.CLIMBING_OVER);
    } else step = -1;
    // The DOS slope accumulator adds only its low byte, retaining the new slope's sign byte.
    const sum = (step < 0 ? -256 : 0) + ((step + lemming.wall.previousStep) & 255);
    if (sum > 2) return releaseRock(simulation, lemming, x, y);
    lemming.x = x;
    if (sum <= -1) {
        lemming.y = y + 1;
        return simulation.enter(lemming, LemmingState.CLIMBING_OVER);
    }
    lemming.wall.previousStep = step & 255;
    lemming.y = y + 8;
    lemming.animation.offsetX = direction > 0 ? -10 : -5;
    lemming.animation.frame = sum * 16 + (frame & 15);
}

function releaseRock(simulation, lemming, x, y) {
    lemming.x = x;
    lemming.y = y + 10;
    simulation.enter(lemming, LemmingState.RELEASING_WALL);
}

/** PROCESS:3c7a. Letting go can finish on a ledge or turn into a short fall. */
export function releaseWall(simulation, lemming) {
    const { terrain } = simulation;
    if (hasVerticalTerrain(terrain, lemming.x, lemming.y, 4)) {
        lemming.y++;
        lemming.direction = -lemming.direction;
        return simulation.enter(lemming, LemmingState.WALKING);
    }
    let finish = hasVerticalTerrain(terrain, lemming.x, lemming.y - 4, 4);
    if (!finish && terrain.has(lemming.x, lemming.y - 10)) {
        if (++lemming.animation.frame < 8) return;
        if (--lemming.wall.releaseLoops !== 0) {
            lemming.animation.frame = 1;
            return;
        }
    }
    lemming.direction = -lemming.direction;
    if (hasVerticalTerrain(terrain, lemming.x + lemming.direction, lemming.y + 3, 4)) {
        lemming.y++;
        lemming.direction = -lemming.direction;
        return simulation.enter(lemming, LemmingState.WALKING);
    }
    simulation.enter(lemming, LemmingState.FALLING);
}
