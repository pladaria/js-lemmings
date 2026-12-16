import { breakTerrain } from "./events.mjs";
import { COLUMNS, ROWS } from "./resources/level.mjs";
import {
    Action,
    change,
    wrap,
    footX,
    bodyRow,
    SOLID,
    STEEL,
    BLOCKED,
    BODY_HEIGHT,
} from "./actions.mjs";

const NO_RIGHT = 4;
const NO_LEFT = 8;
const NO_DOWN = 16;
const NO_UP = 32;

// 0041b057 uses a 100-part animation cycle. Several strokes can share a timestamp.
// Each entry is [percentage, handler, optional row relative to the feet].
const cycles = {
    [Action.BUILD]: [
        [81, layStep],
        [90, advanceBuilder],
    ],
    [Action.DIG]: [
        [25, cutFloor],
        [30, lowerDigger],
    ],
    [Action.MINE]: [
        [12, mine, 3],
        [12, mine, 2],
        [16, mine, 1],
        [16, mine, 0],
        [20, mine, -1],
        ...Array.from({ length: 11 }, (_, i) => [24 + i * 4, moveMiner]),
        [68, advanceMiner],
    ],
    [Action.BASH]: [
        [4, moveBasher],
        [8, moveBasher],
        [12, bash, 0],
        [16, bash, 1],
        ...Array.from({ length: 5 }, (_, i) => [32 + i * 4, moveBasher]),
        [60, bash, 3],
        [64, bash, 2],
        ...Array.from({ length: 5 }, (_, i) => [72 + i * 4, moveBasher]),
        [92, advanceBasher],
    ],
};

export function startWork(actor, action, animations) {
    change(actor, action);
    const forward = action === Action.BUILD || action === Action.MINE;
    actor.x = wrap(Math.floor(actor.x) + Number(forward && actor.direction < 0));
    const duration = animations[action].duration;
    actor.work = {
        cycle: cycles[action],
        duration,
        index: 0,
        cycleStart: 0,
        x: actor.x,
        y: actor.y,
        steps: 0,
        cut: false,
    };
    // 0040bfaa keeps the original column separately from the moving grid position.
    if (action === Action.BASH) actor.work.originX = actor.x;
    if (action === Action.BUILD) actor.age = duration / 16;
}

export function workEventTime(actor) {
    const { cycle, index, duration, cycleStart } = actor.work;
    return cycleStart + (cycle[index][0] * duration) / 100;
}

export function workEvent(sim, actor) {
    const work = actor.work;
    const [, handler, row] = work.cycle[work.index++];
    handler(sim, actor, work, row);
    if (actor.work && work.index === work.cycle.length) {
        work.index = 0;
        work.cycleStart += work.duration;
    }
}

function layStep(sim, actor) {
    for (let offset = 1; offset <= 2; offset++) {
        const x = wrap(footX(actor) + actor.direction * offset);
        sim.cells[bodyRow(actor) * COLUMNS + x] |= SOLID;
    }
    sim.terrainRevision++;
}

function advanceBuilder(sim, actor, work) {
    const { direction } = actor;
    actor.y = Math.max(1, Math.min(ROWS - 1, actor.y + actor.gravity));
    if (sim.cell(footX(actor) + direction, bodyRow(actor))) {
        actor.direction *= -1;
        change(actor, Action.WALK);
        return;
    }
    actor.x = wrap(actor.x + direction);
    if (work.steps >= 9) sim.sound?.("chink", actor);
    if (++work.steps === 12) change(actor, Action.SHRUG);
    else if (sim.cell(footX(actor) + direction, bodyRow(actor, BODY_HEIGHT))) {
        actor.direction *= -1;
        change(actor, Action.WALK);
    }
}

function cut(sim, actor, x, row, forbidden, emitChips) {
    const y = bodyRow(actor, row);
    if (y < 0 || y >= ROWS) return false;
    const index = y * COLUMNS + wrap(x);
    const flags = sim.cells[index];
    if (flags & (STEEL | forbidden | BLOCKED)) {
        sim.sound?.(actor.action === Action.MINE ? "minemetal" : "scrape", actor);
        // 0040c0af reports the obstruction after the whole column is checked.
        if (actor.action === Action.BASH) return true;
        if (flags & BLOCKED) actor.direction *= -1;
        change(actor, Action.WALK);
    } else if (actor.action === Action.BASH ? flags : flags & SOLID) {
        if (emitChips) {
            breakTerrain(sim, x, y, actor.direction);
            if (actor.action === Action.BASH) sim.sound?.("mine", actor);
        }
        sim.cells[index] = 0;
        actor.work.cut = true;
        sim.terrainRevision++;
    }
    return false;
}

function cutFloor(sim, actor) {
    const forbidden = actor.gravity > 0 ? NO_DOWN : NO_UP;
    for (let x = actor.x - 1; actor.work && x <= actor.x + 1; x++)
        cut(sim, actor, x, -1, forbidden, false);
    if (actor.work) {
        breakTerrain(sim, actor.x, bodyRow(actor, -1));
        sim.sound?.("mine", actor);
    }
}

function lowerDigger(sim, actor) {
    actor.y -= actor.gravity;
    if (!sim.supported(actor)) change(actor, Action.FALL);
}

function mine(sim, actor, work, row) {
    work.cut = false;
    const { direction } = actor;
    const forbidden = direction > 0 ? NO_RIGHT : NO_LEFT;
    for (let i = row === 2 ? 2 : 1; actor.work && i <= 2; i++)
        cut(sim, actor, footX(actor) + direction * i, row, forbidden, Math.abs(row) === 1);
    if (row === -1 && actor.work) {
        if (work.cut) sim.sound?.("mine", actor);
        else change(actor, Action.WALK);
    }
}

function moveMiner(sim, actor) {
    // 0041903f adds the horizontal offset twice before the final grid snap.
    actor.x = wrap(actor.x + actor.direction / 6);
    actor.y -= actor.gravity / 12;
}

// 004188a3 completes an already cut stroke if another task takes over
// before the scheduled grid snap. Uncut strokes leave the miner in place.
export function finishMiningStroke(actor) {
    if (actor.action === Action.MINE && actor.work?.cut) snapMiner(actor, actor.work);
}

function snapMiner(actor, work) {
    work.cut = false;
    work.x = wrap(work.x + actor.direction);
    actor.x = work.x;
    work.y -= actor.gravity;
    actor.y = work.y;
}

function advanceMiner(sim, actor, work) {
    snapMiner(actor, work);
    if (!sim.supported(actor)) change(actor, Action.FALL);
}

function moveBasher(sim, actor) {
    actor.x = wrap(actor.x + actor.direction / 13);
}

function bash(sim, actor, work, row) {
    const { direction } = actor;
    const x = Math.floor(actor.x) + direction;
    const forbidden = direction > 0 ? NO_RIGHT : NO_LEFT;
    // 0040c357 sweeps intervening columns before the first successful cut
    // of each cycle. Moving left by 2/13 before the first hit can skip a cell.
    if (!work.cut) {
        const distance = wrap((x - work.originX) * direction);
        for (let i = 1; i < distance; i++) {
            const column = wrap(work.originX + i * direction);
            let blocked = false;
            for (let offset = 0; offset < 4; offset++) {
                if (cut(sim, actor, column, row + offset, forbidden, offset === 0 || offset === 3))
                    blocked = true;
            }
            if (blocked) return change(actor, Action.WALK);
        }
    }
    const blocked = cut(sim, actor, x, row, forbidden, row === 0 || row === 3);
    if (blocked || (!work.cut && row === 0 && work.steps >= 2)) change(actor, Action.WALK);
}

function advanceBasher(sim, actor, work) {
    work.x = wrap(work.x + actor.direction);
    actor.x = work.x;
    if (!work.cut && work.steps >= 2) change(actor, Action.WALK);
    else if (!sim.supported(actor)) change(actor, Action.FALL);
    work.steps++;
    work.cut = false;
}
