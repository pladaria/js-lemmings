import { LemmingState } from "../lemming-states.mjs";
/** PROCESS:6b41. Stacking alternates facing within a single 32-frame animation. */
export function stackBricks(simulation, lemming) {
    const frame = (lemming.animation.frame = (lemming.animation.frame + 1) & 31);
    if (frame === 7 || frame === 23) {
        simulation.addInternalTerrain(
            3,
            frame === 23 ? 1 : 0,
            lemming.x - 7 - (lemming.direction < 0 ? 1 : 0),
            lemming.y - 6,
        );
        if (lemming.building.bricksLeft <= 3) simulation.audio.playEffect(16);
    } else if (frame === 0 || frame === 16) {
        if (--lemming.building.bricksLeft === 0)
            return simulation.enter(lemming, LemmingState.BUILDER_SHRUG);
        if (simulation.terrain.has(lemming.x, lemming.y - 10))
            return simulation.enter(lemming, LemmingState.WALKING);
        lemming.animation.offsetY = -11;
    } else if (frame === 11 || frame === 27) {
        lemming.y -= 2;
        lemming.animation.offsetY = -9;
    } else if (frame === 12 || frame === 28) {
        lemming.direction = -lemming.direction;
        lemming.animation.offsetX = lemming.direction < 0 ? -8 : -7;
        lemming.x -= lemming.direction;
    }
}

/** PROCESS:6c06. The opening and repeat sections place bricks at different offsets. */
export function buildPlatform(simulation, lemming) {
    let frame = lemming.animation.frame + 1;
    if (frame >= 38) {
        if (--lemming.building.bricksLeft === 0)
            return simulation.enter(lemming, LemmingState.PLATFORMER_SHRUG);
        frame = 22;
    }
    lemming.animation.frame = frame;
    const { direction, x, y } = lemming;
    if (frame === 10) {
        simulation.addInternalTerrain(4, 0, x + direction - 5 - (direction < 0 ? 4 : 0), y - 8);
        if (simulation.terrain.has(x + direction * 6, y - 2))
            simulation.enter(lemming, LemmingState.WALKING);
    } else if (frame === 14 || frame === 15) {
        if (frame === 14) lemming.x += direction;
        lemming.y--;
    } else if ([16, 18, 19, 20, 29, 31, 33, 35].includes(frame)) {
        lemming.x += direction;
        if (simulation.terrain.has(lemming.x - (direction < 0 ? 1 : 0), y - 1))
            simulation.enter(lemming, LemmingState.PLATFORMER_SHRUG);
    } else if (frame === 28) {
        if (lemming.building.bricksLeft <= 3) simulation.audio.playEffect(16);
        simulation.addInternalTerrain(4, 0, x + direction - 6 - (direction < 0 ? 2 : 0), y - 6);
        if (simulation.terrain.has(x + direction * 5, y))
            simulation.enter(lemming, LemmingState.WALKING);
    }
}
