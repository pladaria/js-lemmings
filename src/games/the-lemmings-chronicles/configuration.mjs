import frontend from "./frontend-data.mjs";

/** DOS VGA graphics and original campaign, with native browser persistence. */
export default {
    id: "the-lemmings-chronicles",
    title: "The Lemmings Chronicles",
    assetsURL: new URL("../../../assets/the-lemmings-chronicles/", import.meta.url),
    progress: { key: "js-lemmings.progress.the-lemmings-chronicles" },
    preferences: { key: "js-lemmings.preferences.the-lemmings-chronicles" },
    replays: { key: "js-lemmings.replays.the-lemmings-chronicles" },
    audio: { musicSource: "gus", matchCdTempo: true, musicVolume: 1, effectsVolume: 1 },
    frontend,
};
