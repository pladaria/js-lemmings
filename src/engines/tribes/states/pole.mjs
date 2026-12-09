import { LemmingState } from "../lemming-states.mjs";
import { launchLemming, traceBallistics } from "../physics/ballistics.mjs";
import { probeWalkingGround } from "./ground.mjs";

const commit = (lemming, point) => Object.assign(lemming, { x: point.x, y: point.y });

/** PROCESS:488a. The pole follows the stored vault sequence, independent of ballistic motion. */
export function vaultWithPole(simulation, lemming) {
    const pole = lemming.pole;
    const phase = pole.phase;
    if (pole.blocked) {
        if (phase < 25) return simulation.enter(lemming, LemmingState.FAILED_VAULT);
        if (phase !== 54 || pole.contactedPixels > 16) return releasePole(simulation, lemming);
    }
    if (phase < 24) {
        let point = { x: lemming.x, y: lemming.y };
        for (let step = 0; step < 2; step++) {
            point = probeWalkingGround(simulation.terrain, point.x, point.y, lemming.direction);
            if (point.kind !== "ground") {
                commit(lemming, point);
                return simulation.enter(lemming, LemmingState.WALKING);
            }
        }
        commit(lemming, point);
        if (phase === 19 && !simulation.terrain.has(lemming.x + 68 * lemming.direction, lemming.y))
            return simulation.enter(lemming, LemmingState.FAILED_VAULT);
    }
    const pose = simulation.tables.polePoses[phase];
    pole.phase++;
    lemming.animation.frame = pose.frame;
    pole.path = pose.path;
    const target = { x: lemming.x + pose.x * lemming.direction, y: lemming.y - pose.rise };
    const hit = traceBallistics(simulation.terrain, lemming.x, lemming.y, target, 10);
    commit(lemming, hit);
    if (hit.kind !== "clear") return releasePole(simulation, lemming);
    if (pole.phase < 22) {
        pole.x = lemming.x;
        pole.y = lemming.y - 71;
        pole.length = pole.phase < 16 ? pole.phase * 4 : 0;
    }
    if (pole.phase >= 55) releasePole(simulation, lemming);
}

function releasePole(simulation, lemming) {
    const pose = simulation.tables.polePoses[lemming.pole.phase];
    const speed = pose.x === 0 && lemming.pole.phase <= 28 ? 2 : pose.x;
    launchLemming(
        lemming,
        speed * lemming.direction,
        -pose.rise || 0,
        simulation.tables.gravityDelays,
    );
    simulation.enter(lemming, LemmingState.LAUNCHED);
}

/** PROCESS:0b37, VGA:38aa. The drawn pole feeds its first terrain contact into the next update. */
export function presentPole(simulation, lemming) {
    if (lemming.state !== LemmingState.POLE_VAULTING) return;
    const pole = lemming.pole;
    const path = simulation.tables.polePaths[pole.path];
    pole.pixels = [];
    pole.blocked = false;
    pole.contactedPixels = 0;
    for (const [dx, dy] of path.slice(0, pole.length || path.length)) {
        const x = pole.x + dx * lemming.direction;
        const y = pole.y + dy;
        pole.pixels.push({ x, y });
        if (simulation.terrain.has(x, y)) {
            pole.blocked = true;
            break;
        }
        pole.contactedPixels++;
    }
}

/** PROCESS:3b88. A failed planting has a fixed recovery animation rather than an actual jump. */
export function recoverFailedVault(simulation, lemming) {
    if (++lemming.animation.frame === 21) simulation.enter(lemming, LemmingState.WALKING);
}
