import { breakTerrain } from "./events.mjs";
import { COLUMNS, ROWS } from "./resources/level.mjs";
import { SOLID, STEEL, wrap } from "./actions.mjs";

// A route command is deferred until the roller reaches a junction shared by the
// two paths. The index in each path's junction table identifies the same crossing.
function switchRoute(motion, vertex) {
    const { routes, route, requested } = motion;
    if (requested === route) return false;
    const crossing = routes[route].junctions.indexOf(vertex);
    if (crossing < 0) return false;
    motion.route = requested;
    motion.segment = routes[requested].junctions[crossing];
    motion.time = 0;
    return true;
}

// 00451827 reflects unused time at the ends of open paths. Closed paths may
// include a zero-duration copy of the first vertex. A single vertex parks the roller.
function followPath(motion, remaining) {
    while (remaining > 0) {
        const { points, loop } = motion.routes[motion.route];
        const point = points[motion.segment];
        if (points.length === 1) {
            motion.reverse = false;
            if (switchRoute(motion, 0)) continue;
            break;
        }
        const available = motion.reverse ? motion.time : point.duration - motion.time;
        if (!Number.isFinite(available)) break;
        const step = Math.min(remaining, available);
        motion.time += motion.reverse ? -step : step;
        remaining -= step;
        if (remaining <= 0) break;

        const vertex = motion.segment + Number(!motion.reverse);
        if (switchRoute(motion, vertex)) continue;
        if (!loop && (vertex === 0 || vertex === points.length - 1)) {
            motion.reverse = !motion.reverse;
        } else {
            motion.segment = (vertex + points.length - Number(motion.reverse)) % points.length;
            motion.time = motion.reverse ? points[motion.segment].duration : 0;
        }
    }
    const point = motion.routes[motion.route].points[motion.segment];
    motion.x = point.x + point.vx * motion.time;
    motion.y = point.y + point.vy * motion.time;
}

// 0042476f scans only the leading edge, stopping at the first steel cell.
function clearEdge(sim, motion) {
    const { x, y, edge, route, segment, routes, reverse } = motion;
    const direction = routes[route].points[segment].direction ^ Number(reverse);
    const vertical = direction >= 2;
    const left = Math.trunc(x + edge.left),
        right = Math.trunc(x + edge.right);
    const bottom = Math.trunc(y + edge.bottom),
        top = Math.trunc(y + edge.top);
    let cleared = 0;
    const front = [left, right, bottom, top][direction];
    for (let i = vertical ? left : bottom; i <= (vertical ? right : top); i++) {
        const row = vertical ? front : i;
        if (row < 0 || row >= ROWS) continue;
        const index = row * COLUMNS + wrap(vertical ? i : front);
        if (sim.cells[index] & STEEL) {
            motion.reverse = !reverse;
            return;
        }
        if (sim.cells[index] & SOLID) {
            if (cleared++ % 4 === 0) breakTerrain(sim, index % COLUMNS, row, 0, 0.01);
            sim.cells[index] = 0;
            sim.terrainRevision++;
        }
    }
}

export function advanceRoller(sim, trap, dt) {
    const { motion, origin, boxes } = trap;
    clearEdge(sim, motion);
    followPath(motion, dt * motion.speed);
    motion.elapsed += dt;
    const left = motion.x + motion.edge.left,
        bottom = motion.y + motion.edge.bottom;
    for (const box of boxes) {
        box.left += left - origin.left;
        box.right += left - origin.left;
        box.bottom += bottom - origin.bottom;
        box.top += bottom - origin.bottom;
    }
    origin.left = left;
    origin.bottom = bottom;
}
