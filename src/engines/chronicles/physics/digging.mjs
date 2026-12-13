import { CollisionField, COLLISION_CELL_HEIGHT, COLLISION_CELL_WIDTH } from "../collision.mjs";
import { LemmingPose as Pose } from "../lemming-states.mjs";
import { ActionColumnRule, checkActionColumn } from "./action-columns.mjs";

export const DiggingSlope = Object.freeze({
    UPWARD: "upward",
    LEVEL: "level",
    DOWNWARD: "downward",
    VERTICAL: "vertical",
});
const PENDING_TERRAIN = 0x08;

/** Digging branch of c246: startup and alternating movement phases have distinct footprints. */
export function canDig(lemming, collisions, slope) {
    const pose = lemming.motion.pose;
    const starting = pose === Pose.TOOL_REST || pose === Pose.RESUME_DIG;
    const ahead = lemming.direction * COLLISION_CELL_WIDTH;
    const column = (dx, dy, count, emptyAllowed = false) =>
        checkActionColumn(lemming, collisions, dx, dy, count, ActionColumnRule.DIGGABLE, {
            emptyAllowed,
        }).allowed;
    if (slope === DiggingSlope.VERTICAL) return column(0, starting ? 16 : 20, 1);
    if (slope === DiggingSlope.LEVEL) return column(ahead, starting ? 0 : 4, 8);
    if (slope === DiggingSlope.UPWARD) {
        const top = starting ? -4 : 0;
        return column(ahead, top, pose === Pose.DIG_UP ? 6 : 8) && column(0, top, 2, true);
    }
    if (slope === DiggingSlope.DOWNWARD) {
        if (starting) return column(0, 16, 4) && column(ahead, 4, 8, true);
        if (
            pose === Pose.DIG_DOWN_LEVEL ||
            pose === Pose.DIG_DOWN_LEVEL_RECOVERY ||
            pose === Pose.PREPARE_DIG
        )
            return column(0, 20, 4);
        return column(ahead, 4, 8);
    }
    throw new Error(`Unknown Chronicles digging slope ${slope}`);
}

/** c7a6/c824 scan four regions below the feet; empty and solid scans differ at map boundaries. */
export function diggingDepth(lemming, collisions, { offset = 0, solid = false } = {}) {
    const { x, y } = lemming.origin;
    let depth = 0;
    for (let row = 1; row <= 4; row++) {
        const below = y - offset + row * COLLISION_CELL_HEIGHT;
        if (
            x < 0 ||
            below < 0 ||
            x >= collisions.width * COLLISION_CELL_WIDTH ||
            below >= collisions.height * COLLISION_CELL_HEIGHT
        )
            return solid ? depth : 4;
        const fields = collisions.at(x, below);
        const occupied = Boolean(fields & (CollisionField.SOLID | PENDING_TERRAIN));
        if (occupied !== solid || fields & CollisionField.STEEL) break;
        depth++;
    }
    return depth;
}
