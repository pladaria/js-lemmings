// The Windows font has 17-pixel capitals and a baseline 24 pixels down each
// 29-pixel line. Hobo matches that height at 24 pixels per em.
const EM = 24;
const BASELINE = 24;

export function hoboGlyphs({ atlas, glyphs }, original) {
    const letters = new Map();
    for (const [character, metrics] of Object.entries(glyphs)) {
        const [advance, left, top, x, y, width, height] = metrics;
        // Keep the original advances, including fixed-width digits and the
        // space reserved for the previously inverted Spanish punctuation.
        const cell = character === "¿" ? "?" : character === "¡" ? "!" : character;
        const originalWidth = original[cell.codePointAt(0) - 32]?.width;
        const advanceWidth = originalWidth || Math.round(advance * EM);
        if (!width) {
            letters.set(character, { width: advanceWidth });
            continue;
        }
        // Center the glyph inside its old cell. Only compress unusually wide
        // symbols, such as a slash, that would otherwise overlap the next cell.
        const emX = Math.min(EM, advanceWidth / advance);
        letters.set(character, {
            width: advanceWidth,
            left: (advanceWidth - advance * emX) / 2 + left * emX,
            top: BASELINE + top * EM,
            drawWidth: (width * emX) / atlas.size,
            drawHeight: (height * EM) / atlas.size,
            source: { x, y, width, height },
        });
    }
    return letters;
}
