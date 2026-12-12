import { CreatureKind } from "./creature-states.mjs";

export const WorldMarkerKind = Object.freeze({
    ENTRANCE: "entrance",
    LEMMING: "lemming",
    CREATURE: "creature",
});
const creatureKinds = [
    null,
    CreatureKind.HYPNOTIST,
    CreatureKind.BURROWER,
    CreatureKind.WEASEL,
    CreatureKind.SHADOW,
];

/** Resident 8ce8 receives collision-cell positions, including sparse FRL marker offsets. */
export function readWorldMarker(x, y, flags) {
    if (!(flags & 0x0400)) return null;
    const mode = flags & 255;
    if (mode <= 2)
        return {
            kind: WorldMarkerKind.ENTRANCE,
            x,
            y,
            direction: mode & 1 ? -1 : 1,
            alternating: Boolean(mode & 2),
        };
    if (mode === 254 || mode === 255)
        return {
            kind: WorldMarkerKind.LEMMING,
            x,
            y,
            direction: mode === 254 ? 1 : -1,
        };
    if (mode >= 208 && mode < 240) {
        const right = mode >= 224;
        return {
            kind: WorldMarkerKind.CREATURE,
            x,
            y,
            direction: right ? 1 : -1,
            creatureKind: creatureKinds[mode - (right ? 224 : 208)] ?? null,
        };
    }
    return null;
}
