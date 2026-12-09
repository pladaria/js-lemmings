import { LemmingState } from "../lemming-states.mjs";
import { advanceBallistics, correctFallDistance, traceBallistics } from "../physics/ballistics.mjs";

/** PROCESS:6d2c. A diver finishes its takeoff poses before starting the ballistic trace. */
export function diveLemming(simulation, lemming) {
    const poses = lemming.abilities.runner
        ? simulation.tables.runningDiverPoses
        : simulation.tables.diverPoses;
    if (lemming.diving.pose < poses.length) lemming.animation.frame = poses[lemming.diving.pose++];
    if (!lemming.abilities.runner && lemming.animation.frame <= 2) return;
    const target = advanceBallistics(lemming, simulation.tables.gravityDelays);
    const hit = traceBallistics(simulation.terrain, lemming.x, lemming.y, target, 0);
    lemming.x = hit.x;
    lemming.y = hit.y;
    if (hit.kind === "clear") return;
    correctFallDistance(lemming, target.y, hit.y);
    lemming.x = hit.lastFree.x;
    lemming.y = hit.lastFree.y + 1;
    if (simulation.terrain.has(lemming.x, lemming.y))
        return simulation.enter(
            lemming,
            lemming.fall.distance <= 99 ? LemmingState.STUNNED : LemmingState.SPLATTING,
        );
    lemming.motion.vx = Math.floor(-lemming.motion.vx / 4) || 0;
    lemming.motion.vy = Math.floor(lemming.motion.vy / 2);
    simulation.enter(lemming, LemmingState.LAUNCHED);
}
