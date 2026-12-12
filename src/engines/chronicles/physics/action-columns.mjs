import { COLLISION_CELL_HEIGHT, COLLISION_CELL_WIDTH, CollisionField } from "../collision.mjs";

import { FATAL_FALL_COUNTER } from "./falling.mjs";

export const ActionColumnRule = Object.freeze({
    CLEAR: "clear",
    DIGGABLE: "diggable",
    SOLID_OR_WATER: "solid-or-water",
    SOLID: "solid",
    EMPTY: "empty",
});

const BLOCKER = 0x10000000;
const WATER = 0x08000000;
const PENDING_TERRAIN = 0x08;

/** Overlay 2:886a samples a vertical action footprint relative to the actor's current head. */
export function checkActionColumn(
    lemming,
    collisions,
    dx,
    dy,
    height,
    rule,
    { emptyAllowed = false } = {},
) {
    const x = lemming.origin.x + dx;
    let y = lemming.origin.y - lemming.motion.height + 2 + dy;
    let empty = 0;
    for (let row = 0; row < height; row++, y += COLLISION_CELL_HEIGHT) {
        if (
            x < 0 ||
            y < 0 ||
            x >= collisions.width * COLLISION_CELL_WIDTH ||
            y >= collisions.height * COLLISION_CELL_HEIGHT
        )
            continue;
        const fields = collisions.at(x, y);
        if (rule === ActionColumnRule.CLEAR) {
            if (fields & (CollisionField.SOLID | BLOCKER | WATER)) return { allowed: false };
        } else if (rule === ActionColumnRule.DIGGABLE) {
            if (fields & (CollisionField.STEEL | BLOCKER)) return { allowed: false };
            if (!(fields & (CollisionField.SOLID | PENDING_TERRAIN))) empty++;
        } else if (rule === ActionColumnRule.SOLID_OR_WATER) {
            if (fields & WATER) return { allowed: true, fallCounter: FATAL_FALL_COUNTER };
            if (!(fields & CollisionField.SOLID)) return { allowed: false };
        } else if (rule === ActionColumnRule.SOLID || rule === ActionColumnRule.EMPTY) {
            if (fields & CollisionField.STEEL) return { allowed: false };
            if (Boolean(fields & CollisionField.SOLID) !== (rule === ActionColumnRule.SOLID))
                return { allowed: false };
        } else throw new Error(`Unknown Chronicles action column rule ${rule}`);
    }
    // A wholly empty follow-up digging column retains the preceding column's permission.
    return { allowed: empty !== height || emptyAllowed };
}
