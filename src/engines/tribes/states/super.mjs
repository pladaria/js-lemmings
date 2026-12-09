import { LemmingState } from "../lemming-states.mjs";
import { launchLemming } from "../physics/ballistics.mjs";
import {
    advanceRasterPath,
    projectileHeading,
    projectileTip,
} from "../physics/projectile-motion.mjs";

const commit = (lemming, point) => Object.assign(lemming, { x: point.x, y: point.y });

/** PROCESS:3a25. Diagonal-first point traversal, distinct from both ballistic rasterizers. */
export function traceControlledFlight(terrain, start, target) {
    let { x, y } = start;
    let lastFree = { x, y };
    while (x !== target.x || y !== target.y) {
        lastFree = { x, y };
        x += Math.sign(target.x - x);
        y += Math.sign(target.y - y);
        if (terrain.has(x, y)) return { hit: true, x, y, lastFree };
    }
    return { hit: false, x, y, lastFree };
}

/** PROCESS:43ce. Opening, pointer-directed flight, loop and landing are separate native phases. */
export function controlSuperLemming(simulation, lemming) {
    const control = lemming.superLemming.controller;
    Object.assign(lemming.animation, { offsetX: -9, offsetY: -16 });
    switch (control.mode) {
        case "opening":
            if (!simulation.terrain.has(lemming.x, lemming.y)) {
                control.phase = "inactive";
                return simulation.enter(lemming, LemmingState.FALLING);
            }
            if (lemming.animation.frame < 19) {
                lemming.animation.frame++;
                return;
            }
            // The first flight probe begins seven pixels above the standing foot position.
            lemming.y -= 7;
            return flyToPointer(simulation, lemming, control, true);
        case "flying":
            return flyToPointer(simulation, lemming, control, false);
        case "looping": {
            const frame = lemming.animation.frame;
            if (frame === 44) {
                control.mode = "landing";
                lemming.animation.frame = 51;
                lemming.y += 8;
                return lowerForLanding(simulation, lemming, control);
            }
            lemming.animation.frame =
                frame >= 28 && frame < 44 ? frame + 1 : frame === 20 ? 51 : frame - 1;
            const [dx, dy] = simulation.tables.superFlightSteps[frame - 20];
            lemming.x += dx;
            lemming.y += dy;
            control.vy = dy;
            return probeFlight(simulation, lemming, control, lemming);
        }
        case "landing":
            return lowerForLanding(simulation, lemming, control);
        case "descending": {
            const hit = traceControlledFlight(
                simulation.terrain,
                { x: lemming.x, y: lemming.y - 1 },
                { x: lemming.x, y: lemming.y + 3 },
            );
            if (hit.hit) {
                commit(lemming, hit);
                control.mode = "touchdown";
                lemming.animation.frame = 79;
                return finishTouchdown(simulation, lemming, control);
            }
            lemming.y += 3;
            if (++lemming.animation.frame > 79) lemming.animation.frame = 64;
            return;
        }
        case "touchdown":
            return finishTouchdown(simulation, lemming, control);
        case "folding":
            if (++lemming.animation.frame < 20) return;
            return beginClosing(lemming, control);
        case "closing":
            if (--lemming.animation.frame >= 0) return;
            control.phase = "inactive";
            return simulation.enter(lemming, LemmingState.WALKING);
    }
}

function beginClosing(lemming, control) {
    control.mode = "closing";
    lemming.animation.frame = 11;
}

function finishTouchdown(simulation, lemming, control) {
    if (++lemming.animation.frame < 84) return;
    control.mode = "folding";
    lemming.animation.frame = 12;
}

function lowerForLanding(simulation, lemming, control) {
    if (++lemming.animation.frame >= 64) {
        control.mode = "descending";
        lemming.animation.frame = 63;
        return controlSuperLemming(simulation, lemming);
    }
    lemming.y -= simulation.tables.superLandingRise[lemming.animation.frame - 52];
    if (simulation.terrain.has(lemming.x - 9, lemming.y)) crashFlight(simulation, lemming, control);
}

function flyToPointer(simulation, lemming, control, opening) {
    control.x = lemming.x;
    control.y = lemming.y;
    control.vx = simulation.pointer.x - control.x;
    control.vy = simulation.pointer.y - control.y;
    const width = Math.abs(control.vx);
    const height = Math.abs(control.vy);
    if (width < 8 && height < 8) {
        if (opening) {
            lemming.y += 7;
            return beginClosing(lemming, control);
        }
        control.vx = -control.deltaX;
        lemming.direction = control.vx < 0 ? -1 : 1;
        control.deltaY = -control.deltaY;
        control.mode = "looping";
        return controlSuperLemming(simulation, lemming);
    }
    control.mode = "flying";
    control.axis = width > height ? 2 : 3;
    control.heading = projectileHeading(
        control.vx,
        control.vy,
        simulation.tables.projectileHeadingGrid,
    );
    lemming.animation.frame = control.heading + 20;
    const old = { x: control.x, y: control.y };
    advanceRasterPath(
        control,
        {
            width,
            height,
            horizontal: width > height,
            stepX: control.vx < 0 ? -1 : 1,
            stepY: control.vy < 0 ? -1 : 1,
            error: Math.max(width, height) >> 1,
        },
        8,
    );
    control.deltaX = old.x - control.x;
    control.deltaY = old.y - control.y;
    probeFlight(simulation, lemming, control, control);
}

function probeFlight(simulation, lemming, control, position) {
    const tip = projectileTip(
        position.x,
        position.y,
        control.heading,
        simulation.tables.projectileTips.super,
    );
    const start = { x: control.tip.x, y: control.tip.y - 1 };
    control.tip = tip;
    const hit = traceControlledFlight(simulation.terrain, start, tip);
    control.lastFree = hit.lastFree;
    if (hit.hit) return crashFlight(simulation, lemming, control);
    commit(lemming, position);
    Object.assign(lemming.animation, { offsetX: -7, offsetY: -8 });
}

function crashFlight(simulation, lemming, control) {
    const point = control.lastFree;
    commit(lemming, point);
    control.phase = "inactive";
    lemming.direction = 1;
    if (simulation.pureCollision(point.x, point.y - 1) === "water") {
        lemming.y--;
        return simulation.enter(lemming, LemmingState.DROWNING);
    }
    if (control.vy < 0) {
        for (let drop = 1; drop <= 9; drop++)
            if (simulation.terrain.has(point.x, point.y + drop)) {
                lemming.y += drop;
                return simulation.enter(lemming, LemmingState.STUNNED);
            }
        lemming.y += 9;
    }
    if (control.vx < 0) lemming.direction = -1;
    const vx = control.vx < 0 ? control.vx >> 3 : -(-control.vx >> 3);
    const vy = control.vy < 0 ? control.vy >> 3 : -(-control.vy >> 3);
    launchLemming(lemming, vx, vy, simulation.tables.gravityDelays);
    simulation.enter(lemming, LemmingState.LAUNCHED);
}
