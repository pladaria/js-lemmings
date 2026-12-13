import { readFrontendOutline } from "../graphics/frontend-outline.mjs";
import { ChroniclesFrontendPalette } from "../frontend/palettes.mjs";
import { ChroniclesObjectCues } from "../audio/object-cues.mjs";
import { readFgfFont } from "./font.mjs";
import { readPanelBank } from "./panel.mjs";
import { ChroniclesRepository } from "./repository.mjs";
import { readCmpBank, readDelBank, readPcx, readPlanarBitmap } from "./graphics.mjs";
import { readLevelHeader, readObjectPlacements } from "./levels.mjs";
import { readStyleObjects } from "./styles.mjs";
import { ChroniclesMovieStream } from "./movie-stream.mjs";
import { ChroniclesCreatureMotions } from "./creature-motions.mjs";
import { ChroniclesMotions } from "./motions.mjs";
import { FIRST_DEMONSTRATION_LEVEL, LAST_DEMONSTRATION_LEVEL } from "../replay/constants.mjs";
import { readChroniclesReplay } from "../replay/recording.mjs";
import { readChroniclesTutorial } from "../replay/tutorial.mjs";

const LEVEL_BACKGROUND_COLOR = 96;
const number = (id) => String(id).padStart(3, "0");
const cancelled = () => new DOMException("Engine destroyed", "AbortError");

/** Load the edition's own graphics, object definitions, level records and movies. */
export class ChroniclesResources {
    constructor(definition, options) {
        this.repository = new ChroniclesRepository(definition.assetsURL, options);
        this.cache = new Map();
    }

    cached(key, create) {
        if (this.repository.destroyed) return Promise.reject(cancelled());
        if (!this.cache.has(key)) {
            const promise = Promise.resolve().then(create);
            this.cache.set(key, promise);
            promise.catch(() => {
                if (this.cache.get(key) === promise) this.cache.delete(key);
            });
        }
        return this.cache.get(key);
    }

    loadPicture(name) {
        return this.cached(`picture:${name}`, async () => {
            const picture = readPcx(await this.repository.read(`front/${name}.pcx`));
            const paletteIndex = ChroniclesFrontendPalette[name];
            if (paletteIndex === undefined) return picture;
            const bank = await this.repository.read("graphics/fpal.dat");
            if (bank.length !== 16 * 768) throw new RangeError("Invalid frontend palette bank");
            const palette = Uint8Array.from(
                bank.subarray(paletteIndex * 768, (paletteIndex + 1) * 768),
                (component) => component & 63,
            );
            // Scene entry uses FPAL.DAT rather than the palette attached to the PCX file.
            return { ...picture, palette, paletteBits: 6 };
        });
    }

    loadCommon() {
        return this.cached("common", async () => {
            const [pointer, motionBytes, creatureMotionBytes, fadePalettes, font] =
                await Promise.all([
                    this.repository.read("graphics/pointer.raw"),
                    this.repository.read("graphics/lemdata3.dat"),
                    this.repository.read("graphics/credata3.dat"),
                    this.repository.read("graphics/fpal.dat"),
                    this.loadPictures("font"),
                ]);
            if (pointer.length !== 9 * 16 * 16 || fadePalettes.length !== 16 * 256 * 3)
                throw new RangeError("Invalid Chronicles common graphics bank length");
            return {
                pointerData: pointer,
                pointers: Array.from({ length: 9 }, (_, index) =>
                    readPlanarBitmap(pointer.slice(index * 256, (index + 1) * 256), 16, 16, {
                        transparent: 0,
                    }),
                ),
                motions: new ChroniclesMotions(motionBytes),
                creatureMotionData: creatureMotionBytes,
                creatureMotions: new ChroniclesCreatureMotions(creatureMotionBytes),
                fadePalettes,
                font,
            };
        });
    }

    loadAnimation(name) {
        return this.cached(`animation:${name}`, async () => {
            const [index, bytes] = await Promise.all([
                this.repository.read(`${name}.ind`),
                this.repository.read(`${name}.cmp`),
            ]);
            return readCmpBank(index, bytes);
        });
    }

    loadPictures(name) {
        return this.cached(`pictures:${name}`, async () => {
            const [index, bytes] = await Promise.all([
                this.repository.read(`graphics/${name}.din`),
                this.repository.read(`graphics/${name}.del`),
            ]);
            return readDelBank(index, bytes);
        });
    }

    openMovie(name, onBuffering) {
        if (this.repository.destroyed) throw cancelled();
        return new ChroniclesMovieStream(this.repository, name, onBuffering);
    }

    loadTextFont() {
        return this.cached("text-font", async () =>
            readFgfFont(await this.repository.read("graphics/clasic08.fgf")),
        );
    }

    loadDemonstration(id) {
        if (
            !Number.isInteger(id) ||
            id < FIRST_DEMONSTRATION_LEVEL ||
            id > LAST_DEMONSTRATION_LEVEL
        )
            throw new RangeError("Unknown Chronicles demonstration");
        return this.cached(`demonstration:${id}`, async () => {
            const base = `levels/replay/level${number(id)}`;
            const [events, messages] = await Promise.all([
                this.repository.read(`${base}.rep`).then(readChroniclesReplay),
                this.repository.read(`${base}.txt`).then(readChroniclesTutorial),
            ]);
            return { events, messages };
        });
    }

    loadFrontendOutlines() {
        return this.cached("frontend-outlines", async () => {
            const names = [
                "door",
                "bongo",
                "idol",
                "paper",
                "classic",
                "shadow",
                "egypt",
                "exit",
                "map1",
                "map2",
                "map3",
                "map4",
                "ark",
                "one",
                "two",
                "three",
            ];
            return Object.fromEntries(
                await Promise.all(
                    names.map(async (name) => [
                        name,
                        readFrontendOutline(await this.repository.read(`front/${name}.dat`)),
                    ]),
                ),
            );
        });
    }

    loadFrontend() {
        return this.cached("frontend", async () => {
            const names = [
                "bongo",
                "sign",
                "flame",
                "snake",
                "wave",
                "shadow",
                "classic",
                "egypt",
                "curs",
                "cont",
                "font",
            ];
            const [banks, textFont, outlines] = await Promise.all([
                Promise.all(names.map((name) => this.loadPictures(name))),
                this.loadTextFont(),
                this.loadFrontendOutlines(),
            ]);
            return {
                ...Object.fromEntries(names.map((name, index) => [name, banks[index]])),
                outlines,
                textFont,
            };
        });
    }

    loadStyle(id) {
        if (![1, 2, 3].includes(id)) throw new RangeError("Unknown Chronicles graphics style");
        return this.cached(`style:${id}`, async () => {
            const bank = async (prefix) => {
                const name = `styles/${prefix}${number(id)}`;
                const [definitions, fragments, graphics] = await Promise.all(
                    ["obj", "frl", "blk"].map((extension) =>
                        this.repository.read(`${name}.${extension}`),
                    ),
                );
                return readStyleObjects(definitions, fragments, graphics);
            };
            const [destructible, permanent, animations, colors, interfaceColors, objectCueData] =
                await Promise.all([
                    bank("temp"),
                    bank("perm"),
                    this.loadAnimation(`styles/objec${number(id)}`),
                    this.repository.read(`styles/data${number(id)}.pal`),
                    this.repository.read("graphics/game.pal"),
                    this.repository.read(`styles/perm${number(id)}.sfx`),
                ]);
            if (colors.length !== 208 * 3 || interfaceColors.length !== 16 * 3)
                throw new RangeError("Invalid Chronicles level palette length");
            return {
                id,
                destructible,
                permanent,
                animations,
                colors,
                interfaceColors,
                objectCues: new ChroniclesObjectCues(objectCueData),
            };
        });
    }

    loadTribe(id) {
        if (![4, 5, 10].includes(id)) throw new RangeError("Unknown Chronicles tribe graphics");
        return this.cached(`tribe:${id}`, async () => {
            const name = number(id);
            const [animations, colors, panel, auxiliary, panelData, pressedPanel] =
                await Promise.all([
                    this.loadAnimation(`graphics/tribe${name}`),
                    this.repository.read(`graphics/tribe${name}.pal`),
                    this.repository.read(`graphics/pan${name}.raw`),
                    this.repository.read(`graphics/tribe${name}.aux`),
                    Promise.all(
                        ["din", "del"].map((extension) =>
                            this.repository.read(`graphics/tpanl${name}.${extension}`),
                        ),
                    ).then((bytes) => readPanelBank(...bytes)),
                    this.repository.read(`graphics/pan${name}x.raw`),
                ]);
            if (colors.length !== 32 * 3)
                throw new RangeError("Invalid Chronicles tribe palette length");
            if (auxiliary.length !== 64) throw new RangeError("Invalid Chronicles tribe AUX data");
            return {
                id,
                animations,
                colors,
                panel: readPlanarBitmap(panel, 320, 40),
                panelData,
                pressedPanel: readPlanarBitmap(pressedPanel, 320, 40),
                brickBlocks: [0, 16].map((offset) =>
                    readPlanarBitmap(auxiliary.slice(offset, offset + 16), 8, 2),
                ),
                colorRemap: auxiliary.slice(32),
            };
        });
    }

    loadCreature(id) {
        if (!Number.isInteger(id) || id < 0 || id > 4)
            throw new RangeError("Unknown Chronicles creature graphics");
        return this.cached(`creature:${id}`, async () => {
            const name = `graphics/creat${number(id)}`;
            const [animations, colors] = await Promise.all([
                this.loadAnimation(name),
                this.repository.read(`${name}.pal`),
            ]);
            if (colors.length !== 32 * 3)
                throw new RangeError("Invalid Chronicles creature palette length");
            return { id, animations, colors };
        });
    }

    async loadSpriteBanks(level) {
        const creatures = await Promise.all([0, 1, 2, 3, 4].map((id) => this.loadCreature(id)));
        return new Map([
            [1, level.tribe.animations.flatMap((animation) => animation.frames)],
            [2, level.style.animations.flatMap((animation) => animation.frames)],
            ...creatures.map((bank, id) => [
                id + 3,
                bank.animations.flatMap((animation) => animation.frames),
            ]),
        ]);
    }

    async loadLevel(id) {
        if (!Number.isInteger(id) || id < 0 || id > 999)
            throw new RangeError("Invalid Chronicles level ID");
        const header = readLevelHeader(await this.repository.read(`levels/level${number(id)}.dat`));
        const [destructible, permanent, style, tribe] = await Promise.all([
            this.repository
                .read(`levels/temp${number(header.destructibleLayout)}.obs`)
                .then(readObjectPlacements),
            this.repository
                .read(`levels/perm${number(header.permanentLayout)}.obs`)
                .then(readObjectPlacements),
            this.loadStyle(header.style),
            this.loadTribe(header.lemmingStyle),
        ]);
        if (this.repository.destroyed) throw cancelled();
        // Resident c318 and overlay 2:3823 load tribe colors at 0, style at 32 and UI at 240.
        const palette = new Uint8Array(256 * 3);
        palette.set(tribe.colors);
        palette.set(style.colors, 32 * 3);
        palette.set(style.interfaceColors, 240 * 3);
        // Resident c88c calls ba6f to give empty terrain the style's background color.
        const background = LEVEL_BACKGROUND_COLOR * 3;
        palette.copyWithin(0, background, background + 3);
        return { id, ...header, destructible, permanent, style, tribe, palette };
    }

    destroy() {
        this.repository.destroy();
        this.cache.clear();
    }
}
