/** Resident c486 passes the level file ID and its style word to the original b5fa selector. */
export function chroniclesLevelMusic(levelId, style) {
    if (!Number.isInteger(levelId) || levelId < 0 || levelId > 999)
        throw new RangeError("Invalid Chronicles music level");
    if (style === 1) return (levelId % 3) + 2;
    if (style === 2) return (levelId % 2) + 5;
    if (style === 3) return (levelId % 2) + 7;
    return 2;
}

export const ChroniclesMusicSource = Object.freeze({ CD: "cd", GUS: "gus" });

// Duration of the same repeating phrase in milliseconds, GUS at 120 Hz divided by CD.
// Use the original cue ID so forced GUS cues (100 + song) keep their DOS timing.
export const CD_TEMPO_SCALE = Object.freeze({
    2: 4326.7 / 3608.8,
    3: 4363.6 / 3692.2,
    4: 4290.5 / 3582.1,
    5: 10222.4 / 8727.1,
    6: 2330.9 / 1999.6,
    7: 3622.6 / 3096.7,
    8: 2341.5 / 2000,
    9: 3310.3 / 3198.7,
});

/** Resident b642/ae40: IDs above 100 force GUS even with CD music selected. */
export function chroniclesMusicSelection(id, source = ChroniclesMusicSource.CD) {
    if (!Number.isInteger(id) || id === -1) return null;
    const song = id > 100 ? id - 100 : id;
    if (song < 2 || song > 10) throw new RangeError("Unknown Chronicles music cue");
    return source === ChroniclesMusicSource.CD && id < 100
        ? { source: ChroniclesMusicSource.CD, track: id }
        : { source: ChroniclesMusicSource.GUS, song };
}
