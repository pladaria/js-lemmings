import { LemmingState } from "../lemming-states.mjs";
/** PROCESS:52cc/0c93. A tribal bomb launches every nearby actor, including its owner. */
export function blastLemmings(simulation, x, y) {
    simulation.removeMaskedTerrain(1, 0, x - 11, y - 15);
    simulation.effects.push({ bank: "internal", sprite: 10, frame: 0, x: x - 17, y: y - 20 });
    launchBlastWave(simulation, x, y);
    simulation.audio.playEffect(9);
}

export function launchBlastWave(simulation, x, y) {
    for (const lemming of simulation.lemmings) {
        if (!lemming.active || lemming.state === LemmingState.MAGNETIZING) continue;
        const dx = lemming.x - x;
        if (Math.abs(dx) >= 48 || Math.abs(lemming.y - y) >= 48) continue;
        const vx = dx === 0 ? 0 : Math.sign(dx) * (6 - (Math.abs(dx) >> 3));
        const vy = vx === 0 ? -5 : 1 - Math.abs(vx);
        if (dx !== 0) lemming.direction = Math.sign(dx);
        lemming.y--;
        simulation.launch(lemming, vx, vy);
    }
}

export function detonateBomb(simulation, lemming) {
    if (++lemming.animation.frame === 10) blastLemmings(simulation, lemming.x, lemming.y);
}
