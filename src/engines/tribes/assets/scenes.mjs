import {
    decodePlanarPixels,
    readFrontendPalettes,
    readFrontendTexts,
    readSpriteBank,
} from "./graphics.mjs";

/** Original art/text resources, independent of the native scene controllers. No GAL is executed. */
export class TribesSceneResources {
    constructor(repository, defaultPalette) {
        this.repository = repository;
        this.defaultPalette = defaultPalette;
        this.cache = new Map();
    }

    load(
        name,
        {
            directory = "frontend",
            background = name,
            graphics = name,
            backgrounds = `${directory}/screens`,
        } = {},
    ) {
        const key = `${directory}/${backgrounds}/${background}/${graphics}`;
        if (!this.cache.has(key)) {
            const promise = Promise.all([
                background === null
                    ? null
                    : this.repository.read(`${backgrounds}/${background}.dat`),
                this.repository.form(`${directory}/gfxiffs/${graphics}.iff`),
            ]).then(([pixels, form]) => ({
                background: pixels === null ? null : decodePlanarPixels(pixels, 320, 200),
                sprites: readSpriteBank(form, { frontend: true }),
                palettes: readFrontendPalettes(form).map((colors) => {
                    const palette = Uint8Array.from(this.defaultPalette);
                    palette.set(colors);
                    return palette;
                }),
                texts: readFrontendTexts(form).map((bytes) =>
                    String.fromCharCode(...bytes).replace(/\0.*$/s, ""),
                ),
            }));
            this.cache.set(key, promise);
            promise.catch(() => this.cache.delete(key));
        }
        return this.cache.get(key);
    }
}
