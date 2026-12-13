import { ActionColumnRule, checkActionColumn } from "./action-columns.mjs";

export const ConstructionSlope = Object.freeze({
    UPWARD: "upward",
    LEVEL: "level",
    DOWNWARD: "downward",
    VERTICAL: "vertical",
});

/** The construction branch of overlay 2:c246 checks headroom, then the future supporting foot. */
export function canBuild(lemming, collisions, slope) {
    const vertical = slope === ConstructionSlope.VERTICAL;
    const upward = slope === ConstructionSlope.UPWARD;
    const downward = slope === ConstructionSlope.DOWNWARD;
    if (!vertical && !upward && !downward && slope !== ConstructionSlope.LEVEL)
        throw new Error(`Unknown Chronicles construction slope ${slope}`);
    const clearance = checkActionColumn(
        lemming,
        collisions,
        vertical ? 0 : lemming.direction * 8,
        upward || vertical ? -4 : 0,
        vertical ? 2 : downward ? 12 : 10,
        ActionColumnRule.CLEAR,
    );
    if (!clearance.allowed || vertical) return clearance;
    return checkActionColumn(lemming, collisions, 0, 16, 1, ActionColumnRule.SOLID_OR_WATER);
}
