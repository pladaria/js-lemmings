import { LemmingState } from "../lemming-states.mjs";
import { probeWalkingGround } from "./ground.mjs";
import { projectileHeading } from "../physics/projectile-motion.mjs";

/** PROCESS:4d3a. One archer owns the targeting cursor until its firing/recovery sequence ends. */
export function aimBow(simulation, lemming) {
    const archer = lemming.archer;
    if (archer.phase === "opening") {
        if (++lemming.animation.frame !== 16) return;
        archer.phase = "aiming";
        lemming.animation.offsetX = -8;
        lemming.animation.directionFrames = 0;
        return showBowAim(simulation, lemming);
    }
    if (archer.phase === "recovering") {
        if (lemming.animation.frame < 58) lemming.animation.frame += 13;
        else if (--archer.recoveryTicks === 0) finishBow(simulation, lemming, LemmingState.WALKING);
        return;
    }
    if (simulation.pointer.leftPressed) {
        if (--archer.attemptsLeft === 0)
            return finishBow(simulation, lemming, LemmingState.WALKING);
        if (
            !simulation.projectiles.aim(
                "arrow",
                { x: lemming.x, y: lemming.y - 8 },
                simulation.pointer,
            )
        )
            return;
        archer.phase = "recovering";
        simulation.audio.playEffect(2);
    }
    if (!simulation.terrain.has(lemming.x, lemming.y))
        return finishBow(simulation, lemming, LemmingState.FALLING);
    showBowAim(simulation, lemming);
}

function showBowAim(simulation, lemming) {
    const direction = projectileHeading(
        simulation.pointer.x - lemming.x,
        simulation.pointer.y + 8 - lemming.y,
        simulation.tables.projectileHeadingGrid,
    );
    lemming.animation.frame = 32 + simulation.tables.archerPoses[direction >> 1];
}

function finishBow(simulation, lemming, state) {
    simulation.enter(lemming, state);
    simulation.archerAvailable = true;
}

/** PROCESS:41fe. Raise and lower the mortar around its single firing frame. */
export function fireMortar(simulation, lemming) {
    if (!simulation.terrain.has(lemming.x, lemming.y))
        return simulation.enter(lemming, LemmingState.FALLING);
    let frame = lemming.animation.frame + lemming.weapon.motion;
    if (frame < 0) return simulation.enter(lemming, LemmingState.WALKING);
    if (frame === 13) {
        frame = 9;
        lemming.weapon.motion = -lemming.weapon.motion;
    }
    lemming.animation.frame = frame;
    if (frame !== 12) return;
    const projectile = simulation.projectiles.reserve("explosive");
    if (!projectile) return simulation.enter(lemming, LemmingState.WALKING);
    if (
        !simulation.projectiles.release(
            projectile,
            lemming.x + (lemming.direction > 0 ? 1 : -2),
            lemming.y - 1,
            5 * lemming.direction,
            -5,
        )
    )
        simulation.enter(lemming, LemmingState.WALKING);
}

/** PROCESS:4250. Bazooka recoil keeps its own 27-frame sequence. */
export function fireBazooka(simulation, lemming) {
    if (!simulation.terrain.has(lemming.x, lemming.y))
        return simulation.enter(lemming, LemmingState.FALLING);
    const frame = lemming.animation.frame + 1;
    if (frame >= 27) return simulation.enter(lemming, LemmingState.WALKING);
    lemming.animation.frame = frame;
    if (frame !== 10) return;
    const projectile = simulation.projectiles.reserve("explosive");
    if (!projectile) return simulation.enter(lemming, LemmingState.WALKING);
    simulation.projectiles.release(
        projectile,
        lemming.x - (lemming.direction > 0 ? 2 : 5),
        lemming.y - 6,
        8 * lemming.direction,
        -3,
    );
}

/** PROCESS:4093/4297. A running throw snapshots the runner ability when assigned. */
export function throwProjectile(simulation, lemming) {
    const spear = lemming.state === LemmingState.THROWING_SPEAR;
    const weapon = lemming.weapon;
    const projectile = weapon.projectile;
    if (spear) projectile.heading = lemming.direction > 0 ? 15 : 1;
    else if (!simulation.terrain.has(lemming.x, lemming.y)) {
        cancelHeldProjectile(projectile);
        return simulation.enter(lemming, LemmingState.FALLING);
    }
    let frame = lemming.animation.frame + 1;
    if (weapon.running && frame === 25 && --weapon.loopsLeft !== 0) frame = 21;
    lemming.animation.frame = frame;
    const releaseFrame = weapon.running ? (spear ? 26 : 25) : 13;
    if (frame === releaseFrame) {
        if (
            !simulation.projectiles.release(
                projectile,
                lemming.x - (spear ? 1 : 4),
                lemming.y - (spear ? 8 : 6),
                (spear ? (weapon.running ? 7 : 6) : weapon.running ? 6 : 5) * lemming.direction,
                spear ? -4 : -5,
            )
        )
            simulation.enter(lemming, LemmingState.WALKING);
        return;
    }
    if (weapon.running) {
        if (projectile.phase === "held") {
            projectile.x =
                lemming.x +
                (spear ? (lemming.direction > 0 ? 1 : -2) : lemming.direction > 0 ? -1 : -4);
            projectile.y = lemming.y - 10;
        }
        if (frame <= 26) {
            let point = { x: lemming.x, y: lemming.y };
            for (let step = 0; step < 2; step++) {
                point = probeWalkingGround(simulation.terrain, point.x, point.y, lemming.direction);
                if (!spear) {
                    lemming.x = point.x;
                    lemming.y = point.y;
                }
                if (point.kind !== "ground") {
                    cancelHeldProjectile(projectile);
                    return simulation.enter(lemming, LemmingState.WALKING);
                }
            }
            lemming.x = point.x;
            lemming.y = point.y;
        }
        if (frame === 40) simulation.enter(lemming, LemmingState.WALKING);
        return;
    }
    if (projectile.phase === "held" && (!spear || frame < 13)) {
        const [dx, dy] = (
            spear ? simulation.tables.spearHandPoses : simulation.tables.throwerHandPoses
        )[frame];
        projectile.x =
            lemming.x + (lemming.direction > 0 ? dx + (spear ? 4 : 2) : -dx - (spear ? 5 : 7));
        projectile.y = lemming.y + dy - (spear ? 0 : 1);
    }
    if (spear && !simulation.terrain.has(lemming.x, lemming.y)) {
        if (frame < 13) cancelHeldProjectile(projectile);
        return simulation.enter(lemming, LemmingState.FALLING);
    }
    if (frame >= 21) simulation.enter(lemming, LemmingState.WALKING);
}

function cancelHeldProjectile(projectile) {
    if (projectile.phase === "held") projectile.phase = "inactive";
}
