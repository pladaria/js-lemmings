import game from "./definition.mjs";

export default {
    id: game.id,
    title: game.title,
    progress: game.progress,
    assetsURL: new URL("../../../assets/revolution/", import.meta.url),
    creditsURL: new URL("./credits.json", import.meta.url),
    // The language preference is an index. Append new translations to keep existing saves valid.
    locales: ["en", "fr", "de", "it", "es"].map((code) => ({
        code,
        url: new URL("./locales/" + code + ".json", import.meta.url),
    })),
    graphics: {
        // Vertical resolution in pixels. Width follows the selected aspect ratio.
        resolution: 1440,
        font: "hobo", // "hobo" or "original"
        aspectRatio: "16:9", // "4:3" or "16:9"
    },
};
