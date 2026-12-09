import { LemmingState } from "../lemming-states.mjs";
const FORWARD = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
];
const BACKWARD = [
    [-1, 0],
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
];
const SIDE = [
    [0, 1],
    [-1, 0],
    [0, -1],
    [1, 0],
    [-1, 1],
    [-1, -1],
    [1, -1],
    [1, 1],
];
const TANGENT = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
    [1, -1],
    [1, 1],
    [-1, 1],
    [-1, -1],
];

/** PROCESS:6034. Follow a terrain contour, retaining the original corner and pose transitions. */
export function walkMagneticSurface(simulation, lemming) {
    const magnetic = lemming.magnetic;
    const tables = simulation.tables;
    const oldOffset = tables.magneticOffsets[lemming.animation.frame >> 3];
    let point = { x: lemming.x - oldOffset[0], y: lemming.y - oldOffset[1] };
    const phase = (lemming.animation.frame + 1) & 7;
    lemming.animation.frame = phase;
    lemming.x = point.x;
    lemming.y = point.y;
    if (!simulation.terrain.has(point.x, point.y)) return dropFromSurface(simulation, lemming);
    const orientation = magnetic.orientation;
    const facing = lemming.direction < 0 ? 8 : 0;
    if (!tables.magneticMovePhases[phase + (orientation & 4 ? 8 : 0)])
        return showSurfacePose(simulation, lemming, point, orientation);
    if (((point.x - magnetic.lastX) & 252) === 0 && ((point.y - magnetic.lastY) & 252) === 0) {
        if (++magnetic.stuckTicks === 15) return dropFromSurface(simulation, lemming);
    } else {
        magnetic.lastX = point.x;
        magnetic.lastY = point.y;
        magnetic.stuckTicks = 0;
    }
    const origin = point;
    const forward = (lemming.direction < 0 ? BACKWARD : FORWARD)[orientation];
    const side = SIDE[orientation];
    const tangent = TANGENT[orientation];
    const turns = tables.magneticTurns[orientation + facing];
    const advance = (from, vector) => ({ x: from.x + vector[0], y: from.y + vector[1] });
    const solid = (at) => simulation.terrain.has(at.x, at.y);
    let poseOrientation;
    point = advance(origin, forward);
    if (!solid(advance(point, tangent))) {
        if (solid(point)) return showSurfacePose(simulation, lemming, point, orientation);
        const sidePoint = advance(point, side);
        if (!solid(sidePoint)) {
            magnetic.orientation = turns[1];
            poseOrientation = turns[0];
            point = origin;
        } else if (!solid(advance(sidePoint, forward))) {
            magnetic.orientation = turns[0];
            point = origin;
        } else point = advance(advance(origin, forward), side);
    } else {
        const ahead = advance(advance(point, tangent), tangent);
        if (solid(ahead)) {
            // This corner animates around the previous anchor; its probe position is discarded.
            point = origin;
            magnetic.orientation = turns[3];
            poseOrientation = turns[2];
        } else {
            const leading = advance(ahead, forward);
            if (solid(leading) && !solid(advance(leading, tangent))) {
                magnetic.orientation = turns[2];
                point = origin;
            } else point = advance(advance(origin, tangent), forward);
        }
    }
    showSurfacePose(simulation, lemming, point, poseOrientation ?? magnetic.orientation);
}

function showSurfacePose(simulation, lemming, point, orientation) {
    lemming.animation.frame = (lemming.animation.frame & 7) + orientation * 8;
    const [dx, dy] = simulation.tables.magneticOffsets[orientation];
    lemming.x = point.x + dx;
    lemming.y = point.y + dy;
}

function dropFromSurface(simulation, lemming) {
    showSurfacePose(simulation, lemming, lemming, lemming.magnetic.orientation);
    const index = lemming.magnetic.orientation + (lemming.direction < 0 ? 8 : 0);
    if (simulation.tables.magneticFallFacing[index] !== 1) lemming.direction = -lemming.direction;
    simulation.enter(lemming, LemmingState.FALLING);
}
