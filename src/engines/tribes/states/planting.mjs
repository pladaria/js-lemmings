import { LemmingState } from "../lemming-states.mjs";
/** PROCESS:4c25. The final eight poses stamp the original plant frames into the terrain. */
export function plantLemming(simulation, lemming) {
    const frame = ++lemming.animation.frame;
    if (frame === 30) return simulation.enter(lemming, LemmingState.WALKING);
    if (frame >= 22)
        simulation.addInternalTerrain(
            18,
            frame - 22,
            lemming.x - 16 + 3 * lemming.direction,
            lemming.y - 8,
        );
}
