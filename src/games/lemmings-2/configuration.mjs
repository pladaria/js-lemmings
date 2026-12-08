import tables from "./tables.generated.mjs";

/** Original DOS VGA edition, using its own resources and campaign model. */
export default {
    id: "lemmings-2",
    title: "Lemmings 2: The Tribes",
    assetsURL: new URL("../../../assets/lemmings-2/", import.meta.url),
    progress: { key: "js-lemmings.progress.lemmings-2" },
    preferences: { key: "js-lemmings.preferences.lemmings-2" },
    audio: { musicVolume: 0.75, effectsVolume: 1.0 },
    tables,
};
