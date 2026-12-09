import { LemmingState } from "../lemming-states.mjs";
import { CellFlags } from "../map-flags.mjs";

/** PROCESS:3835. The steel probes run after the mask, and ignore decorative steel. */
export function hitsSteel(simulation, lemming, points) {
    for (const [x, y] of points) {
        const cell = simulation.terrain.cellAt(
            lemming.x + x * lemming.direction,
            lemming.y - 1 + y,
        );
        if (cell && cell.flags & CellFlags.STEEL && !(cell.flags & CellFlags.SCENERY)) {
            simulation.audio.playEffect(6);
            return true;
        }
    }
    return false;
}

/** PROCESS:5b97. Dig at frame zero/eight, then test five support pixels to the right. */
export function digDown(simulation, lemming) {
    const frame = (lemming.animation.frame = (lemming.animation.frame + 1) & 15);
    if (frame !== 0 && frame !== 8) return;
    simulation.removeMaskedTerrain(7, 0, lemming.x + lemming.animation.offsetX, lemming.y - 2);
    if (
        hitsSteel(simulation, lemming, [
            [0, 0],
            [-4, 0],
            [4, 0],
        ])
    )
        return simulation.enter(lemming, LemmingState.WALKING);
    lemming.y++;
    for (let x = lemming.x; x <= lemming.x + 4; x++)
        if (simulation.terrain.has(x, lemming.y)) return;
    simulation.enter(lemming, LemmingState.FALLING);
}

/** PROCESS:5cb1. The second swing does not repeat the frame-five empty-wall test. */
export function bashHorizontally(simulation, lemming) {
    const frame = (lemming.animation.frame = (lemming.animation.frame + 1) & 31);
    const phase = frame & 15;
    if (phase >= 2 && phase <= 5) {
        const mask = phase - 2 + (lemming.direction < 0 ? 4 : 0);
        simulation.removeMaskedTerrain(
            5,
            mask,
            lemming.x + lemming.animation.offsetX + lemming.direction,
            lemming.y + lemming.animation.offsetY - 6,
        );
        if (
            hitsSteel(simulation, lemming, [
                [0, -1],
                [7, -6],
                [0, -9],
            ])
        )
            return simulation.enter(lemming, LemmingState.WALKING);
        if (
            frame === 5 &&
            [8, 9, 10].every(
                (distance) =>
                    !simulation.terrain.has(
                        lemming.x + lemming.direction * distance,
                        lemming.y - 6,
                    ),
            )
        )
            simulation.enter(lemming, LemmingState.WALKING);
        return;
    }
    if (phase < 11) return;
    lemming.x += lemming.direction;
    for (let drop = 0; drop < 3; drop++) {
        if (simulation.terrain.has(lemming.x, lemming.y)) return;
        lemming.y++;
    }
    simulation.enter(lemming, LemmingState.FALLING);
}

/** PROCESS:5dbc. Two cutting frames, two advancing phases and an asymmetric vertical step. */
export function mineDiagonally(simulation, lemming) {
    const frame = (lemming.animation.frame = (lemming.animation.frame + 1) % 24);
    if (frame === 0) {
        lemming.y++;
    } else if (frame === 1 || frame === 2) {
        const mask = frame - 1 + (lemming.direction < 0 ? 2 : 0);
        simulation.removeMaskedTerrain(
            2,
            mask,
            lemming.x + lemming.animation.offsetX + (frame === 2 ? lemming.direction : 0),
            lemming.y + lemming.animation.offsetY - 3 + (frame === 2 ? 1 : 0),
        );
        if (
            hitsSteel(simulation, lemming, [
                [0, -1],
                [6, -6],
                [6, -1],
            ])
        )
            simulation.enter(lemming, LemmingState.WALKING);
    } else if (frame === 3 || frame === 15) {
        if (frame === 3) lemming.y++;
        lemming.x += lemming.direction * 2;
        if (!simulation.terrain.has(lemming.x, lemming.y))
            simulation.enter(lemming, LemmingState.FALLING);
    }
}

/** PROCESS:6496. Cutting, advancing and checking the tunnel end have separate phases. */
export function fenceDiagonally(simulation, lemming) {
    const frame = (lemming.animation.frame = (lemming.animation.frame + 1) & 15);
    if (frame === 8) {
        if (
            hitsSteel(simulation, lemming, [
                [12, -3],
                [6, -10],
            ])
        )
            return simulation.enter(lemming, LemmingState.WALKING);
        simulation.removeMaskedTerrain(
            4,
            lemming.direction < 0 ? 1 : 0,
            lemming.x - (lemming.direction < 0 ? 12 : 3),
            lemming.y - 16,
        );
    } else if (frame === 11) {
        const x = lemming.x + lemming.direction + (lemming.direction < 0 ? -12 : 10);
        if (![0, 1, 2].some((offset) => simulation.terrain.has(x + offset, lemming.y - 3)))
            simulation.enter(lemming, LemmingState.WALKING);
    } else if ([4, 7, 12, 15].includes(frame)) {
        const x = lemming.x + lemming.direction;
        let y = lemming.y;
        if (simulation.terrain.has(x, y) || simulation.terrain.has(x, y - 1)) {
            for (let rise = 0; rise < 4; rise++) {
                if (!simulation.terrain.has(x, --y)) {
                    lemming.x = x;
                    lemming.y = y + 1;
                    return;
                }
            }
            lemming.direction = -lemming.direction;
            simulation.enter(lemming, LemmingState.WALKING);
        } else {
            for (let drop = 0; drop < 2; drop++) {
                if (simulation.terrain.has(x, ++y)) {
                    lemming.x = x;
                    lemming.y = y;
                    return;
                }
            }
            lemming.x = x;
            simulation.enter(lemming, LemmingState.FALLING);
        }
    }
}

/** PROCESS:6579. The boot cuts once per cycle after its two steel probes. */
export function stompDown(simulation, lemming) {
    const frame = (lemming.animation.frame = (lemming.animation.frame + 1) & 7);
    lemming.animation.offsetY -= simulation.tables.stomperOffsets[frame];
    if (frame !== 7) return;
    if (
        hitsSteel(simulation, lemming, [
            [-3, 0],
            [3, 0],
        ])
    )
        return simulation.enter(lemming, LemmingState.WALKING);
    simulation.removeMaskedTerrain(3, 0, lemming.x - 8, lemming.y - 6);
    lemming.y += 2;
    if (!simulation.terrain.has(lemming.x, lemming.y))
        simulation.enter(lemming, LemmingState.FALLING);
}

/** PROCESS:5305. A scooper cuts six poses, then steps down at the end of its cycle. */
export function scoopDiagonally(simulation, lemming) {
    const frame = (lemming.animation.frame = (lemming.animation.frame + 1) % 20);
    if (frame < 17 && !simulation.terrain.has(lemming.x, lemming.y))
        return simulation.enter(lemming, LemmingState.FALLING);
    const [dx, dy] = simulation.tables.scooperSteps[frame];
    lemming.x += dx * lemming.direction;
    lemming.y += dy;
    if (frame < 1 || frame > 6) return;
    simulation.removeMaskedTerrain(
        0,
        frame - 1 + (lemming.direction < 0 ? 6 : 0),
        lemming.x + lemming.animation.offsetX,
        lemming.y + lemming.animation.offsetY,
    );
    if (
        hitsSteel(simulation, lemming, [
            [1, 2],
            [7, 0],
            [7, -7],
        ])
    )
        simulation.enter(lemming, LemmingState.WALKING);
}

/** PROCESS:6db8. Fifteen cutting updates; the standing pose itself does not advance. */
export function burnTerrain(simulation, lemming) {
    if (!simulation.terrain.has(lemming.x, lemming.y))
        return simulation.enter(lemming, LemmingState.FALLING);
    lemming.flame.cycle = (lemming.flame.cycle + 1) & 15;
    if (!lemming.flame.cycle) return simulation.enter(lemming, LemmingState.WALKING);
    simulation.removeMaskedTerrain(
        11,
        lemming.direction < 0 ? 1 : 0,
        lemming.x - (lemming.direction < 0 ? 32 : 0),
        lemming.y - 12,
    );
}

/** PROCESS:5ef6. Laser length is rechecked once per sixteen cuts, ending on a repeated length. */
export function laserTerrain(simulation, lemming) {
    lemming.animation.frame = (lemming.animation.frame + 1) & 1;
    if (!simulation.terrain.has(lemming.x, lemming.y))
        return simulation.enter(lemming, LemmingState.FALLING);
    const x = lemming.x + lemming.animation.offsetX + 2 * lemming.direction;
    const y = lemming.y - 17;
    if (lemming.laser.cycle === 0) {
        let length = 0;
        for (; length < 12; length++) {
            const top = y - length * 8;
            if (
                [
                    [6, 0],
                    [9, 0],
                    [9, 7],
                    [6, 7],
                ].some(([dx, dy]) => simulation.terrain.has(x + dx, top + dy))
            )
                break;
            if (top - 8 < 0) break;
        }
        if (length === lemming.laser.previousLength)
            return simulation.enter(lemming, LemmingState.WALKING);
        lemming.laser.previousLength = length;
    }
    lemming.laser.cycle = (lemming.laser.cycle + 1) & 15;
    lemming.laser.beam = {
        x,
        y,
        length: lemming.laser.previousLength + 1,
        frame: lemming.laser.cycle & 3,
    };
    for (let segment = 0; segment <= lemming.laser.previousLength; segment++)
        simulation.removeMaskedTerrain(9, 0, x, y - segment * 8);
}

/** PROCESS:5992. Club swings cut on seven frames, then advance in short separated groups. */
export function bashWithClub(simulation, lemming) {
    const frame = (lemming.animation.frame = (lemming.animation.frame + 1) & 31);
    if (frame >= 3 && frame <= 9) {
        const phase = frame - 3;
        if (hitsSteel(simulation, lemming, simulation.tables.clubSteelProbes[phase]))
            return simulation.enter(lemming, LemmingState.WALKING);
        const [dx, dy] = simulation.tables.clubMaskOffsets[phase];
        simulation.removeMaskedTerrain(
            6,
            phase + (lemming.direction < 0 ? 7 : 0),
            lemming.x + dx * lemming.direction - 8,
            lemming.y + dy - 24,
        );
    } else if ([18, 19, 20, 21, 24, 25, 28, 29].includes(frame)) {
        const x = lemming.x + lemming.direction;
        let y = lemming.y;
        if (!simulation.terrain.has(x, y) && !simulation.terrain.has(x, y - 1)) {
            let supported = false;
            for (let drop = 0; drop < 2; drop++)
                if (simulation.terrain.has(x, ++y)) {
                    supported = true;
                    break;
                }
            if (!supported) return simulation.enter(lemming, LemmingState.FALLING);
        }
        lemming.x = x;
        lemming.y = y;
        if (
            frame === 18 &&
            ![0, 1, 2, 3].some((offset) =>
                simulation.terrain.has(x + (lemming.direction < 0 ? -13 : 10) + offset, y - 6),
            )
        )
            return simulation.enter(lemming, LemmingState.WALKING);
    }
    const [dx, dy] = simulation.tables.clubHandOffsets[frame];
    lemming.attachment = {
        bank: "internal",
        sprite: 9,
        frame: frame + (lemming.direction < 0 ? 32 : 0),
        x: lemming.x + dx * lemming.direction - 8,
        y: lemming.y + dy - 10,
    };
}
