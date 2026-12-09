import { LemmingState } from "../lemming-states.mjs";
/** PROCESS:403e. Wall ascent and the eight-frame ledge transition are distinct states. */
export function climbWall(simulation, lemming) {
    const frame = (lemming.animation.frame = (lemming.animation.frame + 1) & 7);
    if (frame <= 3) {
        if (!simulation.terrain.has(lemming.x, lemming.y - 7 - frame)) {
            lemming.y -= 6 + frame;
            simulation.enter(lemming, LemmingState.CLIMBING_OVER);
        }
        return;
    }
    lemming.y--;
    if (simulation.terrain.has(lemming.x - lemming.direction, lemming.y - 8)) {
        lemming.direction = -lemming.direction;
        lemming.x += lemming.direction * 2;
        simulation.enter(lemming, LemmingState.FALLING);
    }
}

/** PROCESS:5e69. Opening briefly raises the floater; later phases probe two pixels per update. */
export function floatDown(simulation, lemming) {
    const { frame, fall } = simulation.tables.floaterCycle[lemming.fall.cycle];
    lemming.animation.frame = frame;
    lemming.fall.cycle = lemming.fall.cycle === 15 ? 8 : lemming.fall.cycle + 1;
    if (fall <= 0) {
        lemming.y += fall;
        return;
    }
    for (let step = 0; step < fall; step++) {
        if (simulation.terrain.has(lemming.x, lemming.y))
            return simulation.enter(lemming, LemmingState.WALKING);
        lemming.y++;
    }
}
