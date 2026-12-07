/** MAIN.DAT bitmap positions verified in both Lemmings and Xmas 1991. */
export const CLASSIC_MENU_LAYOUT = Object.freeze({
    bufferSize: 0x18000,
    secondBankOffset: 0xf210,
    logoOffset: 0x2080,
    fontOffset: 0x15bc0,
    musicOnOffset: 0xea50,
    effectsOnlyOffset: 0xee30,
    scroller: Object.freeze({
        ribbonOffset: 0x14c10,
        crankOffsets: Object.freeze([0x11c10, 0x13410]),
    }),
});

/** Semantic effect IDs shared by the verified Sound Images banks. */
export const CLASSIC_EFFECT_IDS = Object.freeze({
    "select-skill": 1,
    entrance: 2,
    letsgo: 3,
    assign: 4,
    ohno: 5,
    splat: 8,
    steel: 10,
    explode: 12,
    fire: 13,
    exit: 16,
    water: 17,
    "builder-warning": 18,
});
