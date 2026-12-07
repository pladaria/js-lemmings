import { CLASSIC_EFFECT_IDS, CLASSIC_MENU_LAYOUT } from "../../engines/classic/assets/layouts.mjs";
import tables from "./tables.generated.mjs";

/** Verified resource layout of the original DOS VGA edition. */
export default {
    id: "lemmings",
    title: "Lemmings",
    assetsURL: new URL("../../../assets/lemmings/", import.meta.url),
    progress: {
        key: "js-lemmings.progress.lemmings",
        legacyKey: "lemmings.vga.progress.v1",
    },
    ratings: ["Fun", "Tricky", "Taxing", "Mayhem"].map((name) => ({ name, levels: 30 })),
    tables,
    levels: {
        filename: (file) => `level${String(file).padStart(3, "0")}.dat`,
        alternateHeaders: "oddtable.dat",
    },
    graphics: { styles: [0, 1, 2, 3, 4] },
    mechanics: { climberCancelsShrug: true },
    menu: CLASSIC_MENU_LAYOUT,
    audio: {
        filename: "adlib.dat",
        effects: CLASSIC_EFFECT_IDS,
        bank: {
            decompressedSize: 22125,
            musicBase: 0x0b6e,
            musicPointers: 0x0b6c,
            effectInstruments: 0x54e3,
            effectPointers: 0x55e3,
            volumeLevels: 0x08a7,
            pitchOctaves: 0x0aa7,
            pitchNotes: 0x0b07,
            pitchFrequencies: 0x0927,
            songCount: 21,
            effectCount: 18,
        },
    },
};
