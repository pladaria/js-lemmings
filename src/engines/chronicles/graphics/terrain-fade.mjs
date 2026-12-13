export const TerrainFade = Object.freeze({
    NONE: 0,
    TOP_ROW: 1,
    BOTTOM_ROW: 2,
    COLUMNS_FROM_RIGHT: 3,
    COLUMNS_FROM_LEFT: 4,
    DISSOLVE: 5,
});

// Resident 47b8: original pixel orders, converted from four VGA planes to row-major indices.
const patterns = [
    [0, 1, 2, 3, 4, 5, 6, 7],
    [8, 9, 10, 11, 12, 13, 14, 15],
    [0, 8, 1, 9, 2, 10, 3, 11, 4, 12, 5, 13, 6, 14, 7, 15],
    [7, 15, 6, 14, 5, 13, 4, 12, 3, 11, 2, 10, 1, 9, 0, 8],
    [15, 3, 5, 2, 6, 10, 4, 1, 8, 12, 7, 11, 0, 14, 13, 9],
];
const fullBlock = Array.from({ length: 16 }, (_, index) => index);

/** Resident 4906. The first two fades change a row only when three updates remain. */
export function terrainFadePixels(fade = TerrainFade.NONE, remaining = 0) {
    if (fade === TerrainFade.NONE) return fullBlock;
    if (remaining < 1 || remaining > 7) return [];
    const pattern = patterns[fade - 1];
    if (!pattern) throw new RangeError(`Unknown Chronicles terrain fade ${fade}`);
    if (fade <= TerrainFade.BOTTOM_ROW) return remaining === 3 ? pattern : [];
    return pattern.slice(remaining * 2, remaining * 2 + 2);
}
