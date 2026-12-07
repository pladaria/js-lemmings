import { CLASSIC_EFFECT_IDS, CLASSIC_MENU_LAYOUT } from "../../engines/classic/assets/layouts.mjs";
import tables from "./tables.generated.mjs";

/** Full Holiday 1994 VGA campaign; sequential Frost, Hail, Flurry and Blitz level archives. */
export default {
    id: "holiday-1994",
    title: "Holiday Lemmings 1994",
    assetsURL: new URL("../../../assets/holiday-1994/", import.meta.url),
    ratings: ["Frost", "Hail", "Flurry", "Blitz"].map((name) => ({ name, levels: 16 })),
    tables,
    greeting: tables.greeting,
    levels: {
        layout: "sequential",
        filename: (file) => `level${String(file).padStart(3, "0")}.dat`,
    },
    graphics: { styles: [1, 2] },
    mechanics: { climberCancelsShrug: false },
    ending: { completionInResults: true },
    results: {
        originalLayout: true,
        interludes: [{ level: 32, records: tables.bonusCompletion }],
    },
    menu: CLASSIC_MENU_LAYOUT,
    audio: {
        filename: "adlib.dat",
        effects: CLASSIC_EFFECT_IDS,
        bank: {
            decompressedSize: 11064,
            musicBase: 0x0a7c,
            musicPointers: 0x0a7a,
            effectInstruments: 0x29a4,
            effectPointers: 0x2aa4,
            volumeLevels: 0x07b5,
            pitchOctaves: 0x09b5,
            pitchNotes: 0x0a15,
            pitchFrequencies: 0x0835,
            songCount: 6,
            effectCount: 18,
            maxMusicChannels: 6,
            instrumentCommandBase: 0xa0,
            volumeCommandBase: null,
            volumeCommand: 0x88,
            rhythmControl: 0,
            effectInstrumentFirstChannel: 6,
        },
    },
};
