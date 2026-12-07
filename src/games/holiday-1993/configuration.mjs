import { CLASSIC_EFFECT_IDS, CLASSIC_MENU_LAYOUT } from "../../engines/classic/assets/layouts.mjs";
import tables from "./tables.generated.mjs";

/** Full Holiday 1993 VGA campaign; sequential Flurry and Blitz level archives. */
export default {
    id: "holiday-1993",
    title: "Holiday Lemmings 1993",
    assetsURL: new URL("../../../assets/holiday-1993/", import.meta.url),
    ratings: ["Flurry", "Blitz"].map((name) => ({ name, levels: 16 })),
    tables,
    greeting: tables.greeting,
    levels: {
        layout: "sequential",
        filename: (file) => `level${String(file).padStart(3, "0")}.dat`,
    },
    graphics: { styles: [1, 2] },
    mechanics: { climberCancelsShrug: false },
    ending: { completionInResults: true },
    results: { originalLayout: true },
    menu: CLASSIC_MENU_LAYOUT,
    audio: {
        filename: "adlib.dat",
        effects: CLASSIC_EFFECT_IDS,
        bank: {
            decompressedSize: 5494,
            musicBase: 0x08b2,
            musicPointers: 0x08b0,
            effectInstruments: 0x13ec,
            effectPointers: 0x14ec,
            volumeLevels: 0x05ec,
            pitchOctaves: 0x07ec,
            pitchNotes: 0x084c,
            pitchFrequencies: 0x066c,
            songCount: 3,
            effectCount: 18,
            maxMusicChannels: 5,
            instrumentCommandBase: 0xa0,
            volumeCommandBase: null,
        },
    },
};
