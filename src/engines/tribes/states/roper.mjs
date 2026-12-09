import { LemmingState } from "../lemming-states.mjs";
import { projectileHeading } from "../physics/projectile-motion.mjs";

/** PROCESS:473e. Only one roper can aim; released ropes use the shared projectile/trail pools. */
export function operateRoper(simulation, lemming) {
    const roper = lemming.roper;
    if (roper.mode === "opening") {
        const frame = ++lemming.animation.frame;
        if (frame === 9) {
            lemming.animation.frame = 18;
            simulation.addInternalTerrain(12, 0, lemming.x - 2, lemming.y - 3);
            return;
        }
        if (frame < 29) return;
        roper.mode = "aiming";
        pointRoper(simulation, lemming);
        lemming.animation.directionFrames = 0;
        lemming.animation.offsetX = -8;
        return adjustOrigin(lemming);
    }
    if (roper.mode === "aiming") {
        if (simulation.pointer.leftPressed) {
            roper.firedDirection = simulation.pointer.x < lemming.x ? -1 : 1;
            const projectile = fireRope(simulation, lemming);
            if (!projectile) {
                roper.attemptsLeft--;
                return;
            }
            roper.projectile = projectile;
            lemming.animation.frame += 11;
            roper.mode = "firing";
            simulation.audio.playEffect(2);
            return;
        }
        if (roper.attemptsLeft === 0) return leaveRoper(simulation, lemming, true);
        if (!simulation.terrain.has(lemming.x, lemming.y))
            return leaveRoper(simulation, lemming, false);
        pointRoper(simulation, lemming);
        return adjustOrigin(lemming);
    }
    if (roper.mode === "firing") {
        lemming.animation.frame += 11;
        if (lemming.animation.frame <= 61) return;
        roper.mode = "waiting";
        lemming.animation.frame = roper.firedDirection === 1 ? 0 : 9;
        return;
    }
    if (roper.projectile.phase === "inactive" || roper.projectile.hidden)
        leaveRoper(simulation, lemming, true);
}

function adjustOrigin(lemming) {
    lemming.animation.offsetY = [29, 39].includes(lemming.animation.frame) ? -8 : -10;
}

function pointRoper(simulation, lemming) {
    const heading = projectileHeading(
        simulation.pointer.x - lemming.x,
        simulation.pointer.y + 8 - lemming.y,
        simulation.tables.projectileHeadingGrid,
    );
    lemming.animation.frame = 29 + simulation.tables.roperPoses[heading >> 1];
}

function leaveRoper(simulation, lemming, walking) {
    if (walking) lemming.x -= lemming.direction;
    simulation.roperAvailable = true;
    simulation.enter(lemming, walking ? LemmingState.WALKING : LemmingState.FALLING);
}

/** PROCESS:a762 retains its Y-versus-X comparison when extending a nearby target. */
function fireRope(simulation, lemming) {
    const projectile = simulation.projectiles.reserve("rope");
    if (!projectile) return null;
    const trail = simulation.ropes.reserve(projectile, 64);
    // The original leaves the reserved projectile occupied when both trail slots are in use.
    if (!trail) return null;
    const start = { x: lemming.x, y: lemming.y - 1 };
    const target = { x: simulation.pointer.x, y: simulation.pointer.y };
    let reach = Math.max(Math.abs(target.x - start.x), Math.abs(target.y - start.x));
    if (reach >= 16 && reach < 64) {
        let multiplier = 1;
        do {
            multiplier *= 2;
            reach *= 2;
        } while (reach < 64);
        target.x = start.x + (target.x - start.x) * multiplier;
        target.y = start.y + (target.y - start.y) * multiplier;
    }
    if (!simulation.projectiles.aimReserved(projectile, start, target)) {
        trail.active = false;
        return null;
    }
    trail.previous = { ...start };
    return projectile;
}
