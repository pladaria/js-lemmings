import { ToolDirection } from "../tool-selection.mjs";
import { ActionColumnRule, checkActionColumn } from "../physics/action-columns.mjs";
import { ConstructionSlope, canBuild } from "../physics/building.mjs";
import { DiggingSlope, canDig } from "../physics/digging.mjs";
import { ToolKind } from "../tools.mjs";

const OCTANT_RATIO_SCALE = 44;
const VERTICAL_OCTANT_LIMIT = 18;
const HORIZONTAL_OCTANT_LIMIT = 106;

/** Overlay 2:84df quantizes the vector with its original integer ratio thresholds. */
export function directionAtPointer(actor, point, viewport, previous = null) {
    if (point.y > 160) return previous;
    const dx = Math.floor(point.x) + viewport.x - actor.motion.x - 8;
    const dy = Math.floor(point.y) + viewport.y - actor.motion.y - 8;
    if (!dx && !dy) return null;
    if (!dx) return dy > 0 ? ToolDirection.DOWN : ToolDirection.UP;
    if (!dy) return dx > 0 ? ToolDirection.RIGHT : ToolDirection.LEFT;
    const ratio = Math.floor((Math.abs(dx) * OCTANT_RATIO_SCALE) / Math.abs(dy));
    if (ratio < VERTICAL_OCTANT_LIMIT) return dy > 0 ? ToolDirection.DOWN : ToolDirection.UP;
    if (ratio > HORIZONTAL_OCTANT_LIMIT) return dx > 0 ? ToolDirection.RIGHT : ToolDirection.LEFT;
    if (dx > 0) return dy > 0 ? ToolDirection.DOWN_RIGHT : ToolDirection.UP_RIGHT;
    return dy > 0 ? ToolDirection.DOWN_LEFT : ToolDirection.UP_LEFT;
}

const construction = new Map([
    [ToolDirection.UP, ConstructionSlope.VERTICAL],
    [ToolDirection.UP_RIGHT, ConstructionSlope.UPWARD],
    [ToolDirection.UP_LEFT, ConstructionSlope.UPWARD],
    [ToolDirection.RIGHT, ConstructionSlope.LEVEL],
    [ToolDirection.LEFT, ConstructionSlope.LEVEL],
    [ToolDirection.DOWN_RIGHT, ConstructionSlope.DOWNWARD],
    [ToolDirection.DOWN_LEFT, ConstructionSlope.DOWNWARD],
]);
const digging = new Map([
    [ToolDirection.DOWN, DiggingSlope.VERTICAL],
    [ToolDirection.UP_RIGHT, DiggingSlope.UPWARD],
    [ToolDirection.UP_LEFT, DiggingSlope.UPWARD],
    [ToolDirection.RIGHT, DiggingSlope.LEVEL],
    [ToolDirection.LEFT, DiggingSlope.LEVEL],
    [ToolDirection.DOWN_RIGHT, DiggingSlope.DOWNWARD],
    [ToolDirection.DOWN_LEFT, DiggingSlope.DOWNWARD],
]);
const leftward = new Set([ToolDirection.UP_LEFT, ToolDirection.LEFT, ToolDirection.DOWN_LEFT]);
const rightward = new Set([ToolDirection.UP_RIGHT, ToolDirection.RIGHT, ToolDirection.DOWN_RIGHT]);

/** Original preview clearance can also mark a water-contact fall as fatal. */
export function updateDirectionPermission(actor, collisions, direction) {
    if (direction === null) return false;
    const probe = Object.create(actor);
    if (leftward.has(direction)) probe.direction = -1;
    if (rightward.has(direction)) probe.direction = 1;
    if (actor.carriedTool?.kind === ToolKind.BRICK) {
        const slope = construction.get(direction);
        if (slope === undefined) return false;
        const decision = canBuild(probe, collisions, slope);
        if (decision.fallCounter !== undefined) actor.fall.counter = decision.fallCounter;
        return decision.allowed;
    }
    if (actor.carriedTool?.kind === ToolKind.SPADE) {
        const slope = digging.get(direction);
        return slope !== undefined && canDig(probe, collisions, slope);
    }
    return false;
}

/** bfc4 chooses the first usable suggestion, with a different footprint from confirmation. */
export function initialToolDirection(actor, collisions) {
    const brick = actor.carriedTool?.kind === ToolKind.BRICK;
    const spade = actor.carriedTool?.kind === ToolKind.SPADE;
    if (!brick && !spade) return null;
    const column = (x, y, count, rule, emptyAllowed = false) =>
        checkActionColumn(actor, collisions, x, y, count, rule, { emptyAllowed }).allowed;
    if (brick && column(0, -4, 2, ActionColumnRule.CLEAR)) return ToolDirection.UP;
    if (spade && column(0, 16, 1, ActionColumnRule.DIGGABLE)) return ToolDirection.DOWN;
    const right = [
        ToolDirection.UP_RIGHT,
        ToolDirection.RIGHT,
        ToolDirection.DOWN_RIGHT,
        ToolDirection.DOWN_LEFT,
        ToolDirection.LEFT,
        ToolDirection.UP_LEFT,
    ];
    const down = [
        ToolDirection.DOWN_RIGHT,
        ToolDirection.RIGHT,
        ToolDirection.UP_RIGHT,
        ToolDirection.UP_LEFT,
        ToolDirection.LEFT,
        ToolDirection.DOWN_LEFT,
    ];
    const choices = brick ? right : down;
    if (actor.direction < 0) choices.reverse();
    for (const direction of choices) {
        const x = leftward.has(direction) ? -8 : 8;
        if (brick) {
            const upward =
                direction === ToolDirection.UP_RIGHT || direction === ToolDirection.UP_LEFT;
            const downward =
                direction === ToolDirection.DOWN_RIGHT || direction === ToolDirection.DOWN_LEFT;
            if (column(x, upward ? -4 : 0, downward ? 12 : 10, ActionColumnRule.CLEAR))
                return direction;
        } else if (
            direction === ToolDirection.DOWN_RIGHT ||
            direction === ToolDirection.DOWN_LEFT
        ) {
            if (column(0, 8, 4, ActionColumnRule.DIGGABLE)) return direction;
        } else if (direction === ToolDirection.UP_RIGHT || direction === ToolDirection.UP_LEFT) {
            if (
                column(x, -4, 8, ActionColumnRule.DIGGABLE) &&
                column(0, -4, 2, ActionColumnRule.DIGGABLE, true)
            )
                return direction;
        } else if (column(x, 0, 8, ActionColumnRule.DIGGABLE)) return direction;
    }
    return null;
}
