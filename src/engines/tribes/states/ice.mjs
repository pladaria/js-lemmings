import { LemmingState } from "../lemming-states.mjs";
/** PROCESS:75ec. Skaters and ordinary sliding share the same per-pixel ice probes. */
function moveOnIce(simulation, lemming, steps) {
    let x = lemming.x;
    for (let step = 0; step < steps; step++) {
        const next = x + lemming.direction;
        if (simulation.pureCollision(next, lemming.y) !== "ice") break;
        if (simulation.terrain.has(next, lemming.y - 1)) {
            lemming.y--;
            break;
        }
        x = next;
        if (step === steps - 1) {
            lemming.x = x;
            return;
        }
    }
    lemming.x = x;
    // The imported fLeavingIce is a shared one-shot gate, consumed by the next ice collision.
    simulation.skipIceCollision = !simulation.skipIceCollision;
    simulation.enter(lemming, LemmingState.WALKING);
}

/** PROCESS:75af. Two eight-frame sliding cycles precede the turning animation. */
export function slideOnIce(simulation, lemming) {
    if (!simulation.terrain.has(lemming.x, lemming.y))
        return simulation.enter(lemming, LemmingState.FALLING);
    let frame = lemming.animation.frame + 1;
    if (frame >= 8) {
        if (--lemming.ice.loopsLeft === 0) {
            if (lemming.ice.entryDirection !== lemming.direction) lemming.x -= lemming.direction;
            return simulation.enter(lemming, LemmingState.TURNING_ON_ICE);
        }
        frame = 0;
    }
    lemming.animation.frame = frame;
    moveOnIce(simulation, lemming, 1);
}

/** PROCESS:7629. Hold two poses before turning and starting another slide. */
export function turnOnIce(simulation, lemming) {
    if (!simulation.terrain.has(lemming.x, lemming.y))
        return simulation.enter(lemming, LemmingState.FALLING);
    let frame = lemming.animation.frame;
    if (frame === 4 || frame === 9) {
        if (--lemming.ice.loopsLeft !== 0) return;
        lemming.ice.loopsLeft = frame === 4 ? 4 : 6;
    }
    lemming.animation.frame = ++frame;
    if (frame < 14) return;
    if (!lemming.abilities.skater) lemming.direction = -lemming.direction;
    simulation.enter(lemming, LemmingState.SLIDING_ON_ICE);
}

/** PROCESS:54c4. The skating cycle supplies the original two/three-pixel step pattern. */
export function skateLemming(simulation, lemming) {
    if (!simulation.terrain.has(lemming.x, lemming.y))
        return simulation.enter(lemming, LemmingState.FALLING);
    lemming.ice.cycle = (lemming.ice.cycle + 1) & 31;
    const pose = simulation.tables.skaterCycle[lemming.ice.cycle];
    lemming.animation.frame = pose.frame;
    moveOnIce(simulation, lemming, pose.steps);
}
