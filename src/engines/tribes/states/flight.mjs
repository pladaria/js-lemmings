import { LemmingState } from "../lemming-states.mjs";
import { advanceWindMotion, moveWindBody } from "../physics/wind.mjs";
import { traceBallistics } from "../physics/ballistics.mjs";
import { hitsSteel } from "./excavation.mjs";

const commit = (lemming, point) => {
    lemming.x = point.x;
    lemming.y = point.y;
};

function groundDistance(terrain, x, y, limit) {
    for (let distance = 0; distance < limit; distance++)
        if (terrain.has(x, y + distance)) return distance;
    return null;
}

/** PROCESS:5913. Unroll the carpet, then hover at its original terrain-dependent lift. */
export function flyCarpet(simulation, lemming) {
    if (lemming.animation.frame < 16) {
        if (++lemming.animation.frame === 16) lemming.y--;
        return;
    }
    if (++lemming.animation.frame === 28) lemming.animation.frame = 16;
    const distance = groundDistance(simulation.terrain, lemming.x, lemming.y, 8);
    const lift = distance === null ? -150 : (8 - distance) * 64;
    const target = advanceWindMotion(lemming, simulation.fan, simulation.tables, "carpet", lift);
    target.x += 2 * lemming.direction;
    if (target.y < 0) return simulation.remove(lemming);
    const point = moveWindBody(simulation.terrain, lemming, target);
    const stopped = lemming.x === point.x && lemming.y === point.y;
    commit(lemming, point);
    if (stopped) simulation.enter(lemming, LemmingState.FALLING);
}

/** PROCESS:6eaf. Jetpacks use a stronger near-ground lift and expire after 150 updates. */
export function flyJetpack(simulation, lemming) {
    const distance = groundDistance(simulation.terrain, lemming.x, lemming.y, 12);
    const lift = distance === null ? -300 : (17 - distance) * 64;
    const target = advanceWindMotion(lemming, simulation.fan, simulation.tables, "jetpack", lift);
    if (target.y < 0) return simulation.remove(lemming);
    commit(lemming, moveWindBody(simulation.terrain, lemming, target));
    if (--lemming.flight.fuel === 0) return simulation.enter(lemming, LemmingState.FALLING);
    lemming.flight.cycle = (lemming.flight.cycle + 1) & 7;
    let frame = lemming.animation.frame;
    if (lemming.x === target.x) lemming.animation.frame = 4;
    else if (lemming.x > target.x) {
        if (frame !== 2) lemming.animation.frame = frame + 1 > 2 ? 1 : frame + 1;
    } else if (frame !== 6) lemming.animation.frame = frame + 1 > 3 ? frame + 1 : 4;
}

/** PROCESS:6fd3. Winged flight loses its equipment on either kind of terrain contact. */
export function flyIcarus(simulation, lemming) {
    lemming.animation.frame = (lemming.animation.frame + 1) & 15;
    const target = advanceWindMotion(lemming, simulation.fan, simulation.tables, "icarus");
    if (target.y < 0) return simulation.remove(lemming);
    const hit = traceBallistics(simulation.terrain, lemming.x, lemming.y, target, 8);
    commit(lemming, hit);
    if (hit.kind !== "clear") {
        lemming.x -= lemming.direction;
        simulation.enter(lemming, LemmingState.FALLING);
    }
}

/** PROCESS:7016. Gliders walk from a foot impact but fall from a head impact. */
export function hangGlide(simulation, lemming) {
    const target = advanceWindMotion(lemming, simulation.fan, simulation.tables, "hangGlider");
    const hit = traceBallistics(simulation.terrain, lemming.x, lemming.y, target, 7);
    commit(lemming, hit);
    if (hit.kind === "head") simulation.enter(lemming, LemmingState.FALLING);
    else if (hit.kind === "feet") {
        lemming.x -= lemming.direction;
        simulation.enter(lemming, LemmingState.WALKING);
    }
}

/** PROCESS:6df3. Surfing follows horizontal wind; the vertical impulse is retained but not applied. */
export function surfWater(simulation, lemming) {
    if (lemming.animation.frame < 11) {
        lemming.animation.frame++;
        return;
    }
    const target = advanceWindMotion(lemming, simulation.fan, simulation.tables, "surfer");
    if (target.x === lemming.x) {
        if (--lemming.surfing.idleTicksLeft === 0)
            return simulation.enter(lemming, LemmingState.DROWNING);
        if (++lemming.animation.frame >= 20) lemming.animation.frame = 11;
        return;
    }
    lemming.x = target.x;
    lemming.animation.frame = 11;
    lemming.surfing.idleTicksLeft = 45;
    if (simulation.terrain.has(lemming.x + 10 * lemming.direction, lemming.y)) {
        lemming.y--;
        simulation.enter(lemming, LemmingState.JUMPING);
    }
}

/** PROCESS:6e59. The canopy drifts horizontally, with a fixed one-pixel downward target. */
export function parachuteDown(simulation, lemming) {
    lemming.animation.frame = (lemming.animation.frame + 1) & 15;
    const wind = advanceWindMotion(lemming, simulation.fan, simulation.tables, "parachute");
    const target = { x: wind.x, y: lemming.y + 1 };
    let { x, y } = lemming;
    while (x !== target.x || y !== target.y) {
        const previous = { x, y };
        x += Math.sign(target.x - x);
        y += Math.sign(target.y - y);
        if (simulation.terrain.has(x, y)) {
            commit(lemming, previous);
            return simulation.enter(lemming, LemmingState.WALKING);
        }
    }
    commit(lemming, target);
    lemming.attachment = {
        bank: "internal",
        sprite: 19,
        frame: lemming.animation.frame,
        x: lemming.x - 8,
        y: lemming.y - 17,
    };
}

/** PROCESS:6f6f. A twister cuts before checking support and its four steel probes. */
export function twistTerrain(simulation, lemming) {
    lemming.animation.frame = (lemming.animation.frame + 1) & 15;
    commit(lemming, advanceWindMotion(lemming, simulation.fan, simulation.tables, "twister"));
    simulation.removeMaskedTerrain(
        10,
        0,
        lemming.x + lemming.animation.offsetX,
        lemming.y + lemming.animation.offsetY,
    );
    if (groundDistance(simulation.terrain, lemming.x, lemming.y, 5) === null)
        return simulation.enter(lemming, LemmingState.FALLING);
    if (
        hitsSteel(simulation, lemming, [
            [0, 0],
            [4, -6],
            [0, -11],
            [-4, -6],
        ])
    )
        simulation.enter(lemming, LemmingState.WALKING);
}

/** PROCESS:51ca. Balloon contact probes follow the point motion, separate from the body. */
export function flyBalloon(simulation, lemming) {
    if (lemming.attachment?.sprite === 1) return simulation.enter(lemming, LemmingState.FALLING);
    if (++lemming.animation.frame === 17) lemming.animation.frame = 9;
    if (lemming.animation.frame > 7) {
        const target = advanceWindMotion(lemming, simulation.fan, simulation.tables, "balloon");
        if (target.y < 0) return simulation.remove(lemming);
        moveBalloonPoint(simulation, lemming, target);
        const bounds = simulation.limits;
        if (
            simulation.tables.balloonProbes.some(([dx, dy]) => {
                const x = lemming.x + dx;
                const y = lemming.y + dy;
                return (
                    x > bounds.left && x < bounds.right && y >= 0 && simulation.terrain.has(x, y)
                );
            })
        ) {
            simulation.effects.push({
                bank: "internal",
                sprite: 1,
                frame: 0,
                x: lemming.x - 24,
                y: lemming.y - 56,
            });
            simulation.audio.playEffect(3);
            return simulation.enter(lemming, LemmingState.FALLING);
        }
    }
    const pose = simulation.tables.balloonPoses[lemming.animation.frame];
    lemming.attachment = {
        bank: "internal",
        sprite: 0,
        frame: pose.frame,
        x: lemming.x - 7,
        y: lemming.y - pose.rise,
    };
}

function moveBalloonPoint(simulation, lemming, target) {
    for (const axis of ["x", "y"]) {
        const step = Math.sign(target[axis] - lemming[axis]);
        while (lemming[axis] !== target[axis]) {
            const x = lemming.x + (axis === "x" ? step : 0);
            const y = lemming.y + (axis === "y" ? step : 0);
            if (simulation.terrain.has(x, y)) {
                if (axis === "y") lemming.flight.vy = -lemming.flight.vy;
                break;
            }
            lemming[axis] += step;
        }
    }
}
