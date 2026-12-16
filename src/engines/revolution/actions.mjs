import { COLUMNS } from "./resources/level.mjs";

export const Action = Object.freeze({
    CARTWHEEL: "cartwheel",
    DROWN: "drown",
    FALL: "fall",
    WALK: "walk",
    CLIMB: "climb",
    FLIP: "flip",
    OPEN: "umbopen",
    FLOAT: "float",
    MINE: "mine",
    BASH: "bash",
    DIG: "dig",
    BLOCK: "block",
    EXPLODE: "explode",
    BUILD: "build",
    SHRUG: "shrug",
});

export const SOLID = 1;
export const STEEL = 2;
export const WATER_LEMMING = 1;
export const ACID_LEMMING = 2;
export const WEASEL = 3;
export const HAZARD = 0x40;
export const PUNCHES = ["punch0", "punch1", "punch2", "punch3"];
export const GRAVITY_PAD = 0x8000;
export const WATER = 0x200;
export const BLOCKED = 0x800;
export const TRAMPOLINE = 0x1000;
export const BODY_HEIGHT = 3;
export const CRUMBLING = 0x100;
export const PASS_THROUGH = 0x80;
export const LAVA = 0x2000;
export const ACID = 0x4000;
export const FLUID = WATER | ACID | LAVA;
export const GATE = 0x400;
export const ANY_EXIT = 4;
export const wrap = (x) => (x + COLUMNS) % COLUMNS;
export const footX = (actor) => Math.floor(actor.x) - Number(actor.direction < 0);
// Y is the boundary at the feet. With inverted gravity the body occupies
// the cells below that boundary, and the supporting surface is above it.
export function bodyRow(actor, offset = 0) {
    const gravity = actor.gravity ?? 1;
    return Math.floor(actor.y) + offset * gravity - Number(gravity < 0);
}

export const baseY = (actor) => actor.y - (actor.gravity < 0 ? BODY_HEIGHT : 0);

export function canStandOnFluid(actor, flags) {
    return Boolean(
        (actor.species === WATER_LEMMING && flags & WATER) ||
        (actor.species === ACID_LEMMING && flags & ACID),
    );
}

export function change(actor, action) {
    actor.spinDuration = 0;
    actor.work = null;
    actor.action = action;
    actor.age = 0;
    actor.fallen = 0;
    actor.travel = 0;
}
