import { LemmingState } from "../lemming-states.mjs";
import { CellFlags } from "../map-flags.mjs";

/** PROCESS:3b0d. Attractors loop their tribe-specific performance while supported. */
export function performAttractor(simulation, lemming) {
    if (!simulation.terrain.has(lemming.x, lemming.y))
        return simulation.enter(lemming, LemmingState.FALLING);
    lemming.animation.frame = (lemming.animation.frame + 1) % simulation.animationLength(lemming);
}

/** PROCESS:08ba/097e. Mark the original sixteen-by-ten cell stencil around each performer. */
export function rebuildAttractors(simulation) {
    for (const cell of simulation.terrain.cells) cell.flags &= ~CellFlags.ATTRACTOR;
    for (const lemming of simulation.lemmings) {
        if (!lemming.active || lemming.state !== LemmingState.ATTRACTING) continue;
        const left = Math.max(0, lemming.x - 128);
        const top = Math.max(0, lemming.y - 40);
        const skipped = lemming.x < 128 ? (128 - lemming.x) >> 4 : 0;
        for (let row = 0; row < 10; row++) {
            const stencil = simulation.tables.attractorRows[row];
            for (let column = skipped; column < 16; column++) {
                if (!(stencil & (0x8000 >> column))) continue;
                const cell = simulation.terrain.cellAt(
                    left + (column - skipped) * 16,
                    top + row * 8,
                );
                if (cell) cell.flags |= CellFlags.ATTRACTOR;
            }
        }
    }
}
