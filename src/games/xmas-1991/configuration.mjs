import { CLASSIC_EFFECT_IDS, CLASSIC_MENU_LAYOUT } from "../../engines/classic/assets/layouts.mjs";
import tables from "./tables.generated.mjs";

/** Xmas 1991's four-level VGA demo; opening/closing DOS advertisements are omitted. */
export default {
    id: "xmas-1991",
    title: "Xmas Lemmings 1991",
    assetsURL: new URL("../../../assets/xmas-1991/", import.meta.url),
    ratings: [{ name: "Xmas", levels: 4 }],
    tables,
    levels: {
        layout: "sequential",
        filename: (file) => `level${String(file).padStart(3, "0")}.dat`,
    },
    graphics: { styles: [0, 2] },
    mechanics: { climberCancelsShrug: false },
    ending: { completionInResults: true },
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
