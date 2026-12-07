import { CLASSIC_EFFECT_IDS, CLASSIC_MENU_LAYOUT } from "../../engines/classic/assets/layouts.mjs";
import tables from "./tables.generated.mjs";

/** Verified Oh No! VGA layouts; campaign order is independent of archive section numbering. */
export default {
    id: "oh-no-more-lemmings",
    title: "Oh No! More Lemmings",
    assetsURL: new URL("../../../assets/oh-no-more-lemmings/", import.meta.url),
    ratings: ["Tame", "Crazy", "Wild", "Wicked", "Havoc"].map((name) => ({ name, levels: 20 })),
    tables,
    levels: {
        layout: "sequential",
        filename: (file) => `dlvel${String(file).padStart(3, "0")}.dat`,
        superLemmingUpdatesPerSecond: 70,
    },
    graphics: { styles: [0, 1, 2, 3] },
    mechanics: { climberCancelsShrug: false },
    ending: { showResults: false },
    menu: {
        ...CLASSIC_MENU_LAYOUT,
        bufferSize: 0x18400,
        fontOffset: 0x15f8c,
    },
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
