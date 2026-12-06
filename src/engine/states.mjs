import { Trigger } from "./objects.mjs";
import { RULES } from "./rules.mjs";
const advance = (lemming, frames) => (lemming.frame = (lemming.frame + 1) % frames);
const outside = (lemming) => lemming.x < RULES.leftBoundary || lemming.x >= RULES.rightBoundary;
const ground = (game, lemming, dx = 0, dy = 0) =>
    game.terrain.has(lemming.x + dx, Math.max(0, lemming.y + dy));
function walk(lemming, game) {
    lemming.transition("walking", game);
}
function fall(lemming, game) {
    lemming.transition("falling", game);
}
function clampCeiling(lemming, game) {
    const top = lemming.state === "building" ? -13 : -10;
    if (lemming.y + top <= -6) {
        lemming.y = -7 - top;
        lemming.direction = -lemming.direction;
        if (lemming.state === "stepping") walk(lemming, game);
    }
}
/** Walk, step down up to three pixels, or climb a rise before turning around. */
function walking(lemming, game) {
    advance(lemming, 8);
    lemming.x += lemming.direction;
    if (outside(lemming)) {
        lemming.direction = -lemming.direction;
        return;
    }
    if (ground(game, lemming)) {
        let rise = 1;
        while (rise <= 7 && ground(game, lemming, 0, -rise)) rise++;
        if (rise > 7) {
            if (lemming.climber) lemming.transition("climbing", game);
            else lemming.direction = -lemming.direction;
            return;
        }
        if (rise <= 3) lemming.y -= rise - 1;
        else {
            lemming.y -= 2;
            lemming.transition("stepping", game);
            lemming.frame = 8;
        }
        clampCeiling(lemming, game);
    } else {
        let drop = 1;
        while (drop < 4 && !ground(game, lemming, 0, drop)) drop++;
        lemming.y += drop;
        if (drop === 4) fall(lemming, game);
    }
}
function stepping(lemming, game) {
    lemming.y--;
    if (ground(game, lemming)) {
        lemming.y--;
        if (ground(game, lemming)) {
            clampCeiling(lemming, game);
            return;
        }
    }
    lemming.y++;
    walk(lemming, game);
    clampCeiling(lemming, game);
}
function falling(lemming, game) {
    advance(lemming, 4);
    if (lemming.fallDistance > 16 && lemming.floater) {
        lemming.transition("floating", game);
        return;
    }
    for (let dy = 0; dy < 3; dy++) {
        if (ground(game, lemming)) {
            lemming.transition(
                lemming.fallDistance > RULES.fatalFallDistance ? "splatting" : "walking",
                game,
            );
            return;
        }
        lemming.y++;
        if (lemming.y >= RULES.deathBoundaryY) {
            lemming.remove(game);
            return;
        }
    }
    lemming.fallDistance += 3;
}
const FLOAT_OPENING = [
    [1, 3],
    [2, 3],
    [3, 3],
    [5, 3],
    [5, -1],
    [5, 0],
    [5, 1],
    [5, 1],
    [5, 2],
];
const FLOAT_LOOP = [6, 7, 7, 6, 5, 4, 4, 5];
function floating(lemming, game) {
    const step = lemming.motionStep++;
    const [frame, speed] =
        step < FLOAT_OPENING.length
            ? FLOAT_OPENING[step]
            : [FLOAT_LOOP[(step - FLOAT_OPENING.length) % 8], 2];
    lemming.frame = frame;
    if (speed <= 0) {
        lemming.y += speed;
        return;
    }
    for (let i = 0; i < speed; i++) {
        if (ground(game, lemming)) {
            walk(lemming, game);
            return;
        }
        lemming.y++;
    }
}
function climbing(lemming, game) {
    const phase = advance(lemming, 8);
    if (phase < 4) {
        if (!ground(game, lemming, 0, -7 - phase)) {
            lemming.y += 2 - phase;
            lemming.transition("hoisting", game);
            clampCeiling(lemming, game);
        }
    } else {
        lemming.y--;
        if (lemming.y - 12 <= -6 || ground(game, lemming, -lemming.direction, -8)) {
            fall(lemming, game);
            lemming.direction = -lemming.direction;
            lemming.x += 2 * lemming.direction;
        }
    }
}
function hoisting(lemming, game) {
    const phase = advance(lemming, 8);
    if (phase === 0) walk(lemming, game);
    else if (phase < 5) {
        lemming.y -= 2;
        clampCeiling(lemming, game);
    }
}
function jumping(lemming, game) {
    advance(lemming, 8);
    if (lemming.frame === 0) walk(lemming, game);
}
function building(lemming, game) {
    const phase = advance(lemming, 16);
    if (phase === 9) {
        const left = lemming.x - (lemming.direction < 0 ? 4 : 0);
        for (let x = 0; x < 6; x++) game.terrain.set(left + x, lemming.y - 1, 8, true);
        return false;
    }
    if (phase === 10 && lemming.bricks < 4) game.audio.effect("builder-warning");
    if (phase !== 0) return;
    lemming.x += lemming.direction;
    lemming.y--;
    if (outside(lemming) || ground(game, lemming, 0, -1)) {
        lemming.direction = -lemming.direction;
        walk(lemming, game);
        return;
    }
    lemming.x += lemming.direction;
    if (ground(game, lemming, 0, -1)) {
        lemming.direction = -lemming.direction;
        walk(lemming, game);
        return;
    }
    if (--lemming.bricks === 0) {
        lemming.transition("shrugging", game);
        return;
    }
    if (ground(game, lemming, 2 * lemming.direction, -9) || outside(lemming)) {
        lemming.direction = -lemming.direction;
        walk(lemming, game);
        return;
    }
    if (lemming.y - 13 <= -6) walk(lemming, game);
}
/** The first dig removes two preparation rows; later digs occur twice per cycle. */
function digging(lemming, game) {
    let dig = false;
    if (lemming.firstDig) {
        game.terrain.eraseRow(lemming.x - 4, lemming.y - 2, 9);
        game.terrain.eraseRow(lemming.x - 4, lemming.y - 1, 9);
        lemming.firstDig = false;
        dig = true;
    } else {
        advance(lemming, 16);
        dig = lemming.frame === 0 || lemming.frame === 8;
    }
    if (!dig) return false;
    const removed = game.terrain.eraseRow(lemming.x - 4, lemming.y, 9);
    lemming.y++;
    if (!removed) fall(lemming, game);
    else if (game.interactions.at(lemming.x, lemming.y).type === Trigger.STEEL) {
        game.audio.effect("steel");
        walk(lemming, game);
    }
}
/** Original masks are applied on swing frames 2–5; motion occurs on frames 11–15. */
function bashing(lemming, game) {
    const phase = advance(lemming, 32),
        swing = phase & 15;
    if (swing >= 2 && swing <= 5) {
        const mask = game.masks.bashing[swing - 2 + (lemming.direction < 0 ? 4 : 0)];
        game.terrain.eraseMask(mask, lemming.x - 8, lemming.y - 10);
        if (
            phase === 5 &&
            ![8, 9, 10, 11].some((x) => ground(game, lemming, x * lemming.direction, -6))
        )
            walk(lemming, game);
        return false;
    }
    if (swing < 11) return false;
    lemming.x += lemming.direction;
    if (outside(lemming)) {
        lemming.direction = -lemming.direction;
        walk(lemming, game);
        return;
    }
    let drop = 0;
    while (drop < 3 && !ground(game, lemming)) {
        lemming.y++;
        drop++;
    }
    if (drop === 3) {
        fall(lemming, game);
        return;
    }
    const obstacle = game.interactions.at(
        Math.floor(lemming.x / 4) * 4 + lemming.direction * 8,
        Math.floor(lemming.y / 4) * 4 - 8,
    ).type;
    if (
        obstacle === Trigger.STEEL ||
        (obstacle === Trigger.ONE_WAY_LEFT && lemming.direction > 0) ||
        (obstacle === Trigger.ONE_WAY_RIGHT && lemming.direction < 0)
    ) {
        game.audio.effect("steel");
        lemming.direction = -lemming.direction;
        walk(lemming, game);
    }
}
function mining(lemming, game) {
    const phase = advance(lemming, 24);
    if (phase === 1 || phase === 2) {
        const mask = game.masks.mining[phase - 1 + (lemming.direction < 0 ? 2 : 0)];
        game.terrain.eraseMask(
            mask,
            lemming.x - 8 + (phase === 2 ? lemming.direction : 0),
            lemming.y - 13 + (phase === 2 ? 1 : 0),
        );
        return false;
    }
    if (phase === 0) {
        lemming.y++;
        return;
    }
    if (phase !== 3 && phase !== 15) return false;
    lemming.x += 2 * lemming.direction;
    if (phase === 3) lemming.y++;
    if (outside(lemming)) {
        lemming.direction = -lemming.direction;
        walk(lemming, game);
        return;
    }
    if (!ground(game, lemming)) {
        fall(lemming, game);
        return;
    }
    const obstacle = game.interactions.at(lemming.x, lemming.y).type;
    if (
        obstacle === Trigger.STEEL ||
        (obstacle === Trigger.ONE_WAY_LEFT && lemming.direction > 0) ||
        (obstacle === Trigger.ONE_WAY_RIGHT && lemming.direction < 0)
    ) {
        game.audio.effect("steel");
        lemming.direction = -lemming.direction;
        walk(lemming, game);
    }
}
function blocking(lemming, game) {
    advance(lemming, 16);
    if (!ground(game, lemming)) {
        walk(lemming, game);
    }
    return false;
}
function shrugging(lemming, game) {
    if (advance(lemming, 8) === 0) walk(lemming, game);
    else return false;
}
function drowning(lemming, game) {
    if (advance(lemming, 16) === 0) lemming.remove(game);
    else if (!ground(game, lemming, 8 * lemming.direction)) lemming.x += lemming.direction;
    return false;
}
function splatting(lemming, game) {
    if (advance(lemming, 16) === 0) lemming.remove(game);
    return false;
}
function exiting(lemming, game) {
    if (advance(lemming, 8) === 0) {
        game.saved++;
        lemming.remove(game);
    }
    return false;
}
function frying(lemming, game) {
    if (++lemming.frame === 14) lemming.remove(game);
    return false;
}
function ohno(lemming, game) {
    if (advance(lemming, 16) === 0) {
        lemming.transition("exploding", game);
        return false;
    }
    for (let dy = 0; dy < 3; dy++) {
        if (ground(game, lemming)) break;
        lemming.y++;
    }
}
function exploding(lemming, game) {
    if (lemming.explosionAge++ === 0) {
        game.audio.effect("explode");
        const material = game.interactions.at(lemming.x, lemming.y).type;
        game.interactions.removeBlocker(lemming);
        if (material !== Trigger.STEEL && material !== Trigger.WATER)
            game.terrain.eraseMask(game.masks.exploding[0], lemming.x - 8, lemming.y - 14);
    }
    lemming.frame = lemming.explosionAge;
    if (lemming.explosionAge >= 52) lemming.remove(game);
    return false;
}
export const states = Object.freeze({
    walking,
    stepping,
    falling,
    floating,
    climbing,
    hoisting,
    jumping,
    building,
    digging,
    bashing,
    mining,
    blocking,
    shrugging,
    drowning,
    splatting,
    exiting,
    frying,
    ohno,
    exploding,
});
export function updateLemming(lemming, game) {
    if (!lemming.alive) return;
    if (lemming.bombTicks !== null && --lemming.bombTicks === 0) {
        lemming.bombTicks = null;
        lemming.transition(
            ["falling", "floating", "drowning", "frying"].includes(lemming.state)
                ? "exploding"
                : "ohno",
            game,
        );
        return;
    }
    const interact = states[lemming.state](lemming, game);
    if (lemming.y >= RULES.deathBoundaryY) {
        lemming.remove(game);
        return;
    }
    if (interact !== false && lemming.alive) game.interact(lemming);
}
