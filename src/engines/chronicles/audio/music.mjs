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

/** Resident b642/ae40: IDs above 100 force GUS even with CD music selected. */
export function chroniclesMusicSelection(id, source = ChroniclesMusicSource.CD) {
    if (!Number.isInteger(id) || id === -1) return null;
    const song = id > 100 ? id - 100 : id;
    if (song < 2 || song > 10) throw new RangeError("Unknown Chronicles music cue");
    return source === ChroniclesMusicSource.CD && id < 100
        ? { source: ChroniclesMusicSource.CD, track: id }
        : { source: ChroniclesMusicSource.GUS, song };
}
