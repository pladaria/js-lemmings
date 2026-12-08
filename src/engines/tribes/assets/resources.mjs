import { readLemmingAnimations, readSpriteBank } from "./graphics.mjs";
import { readTribesLevel } from "./level.mjs";
import { TribesRepository } from "./repository.mjs";
import { readTribesStyle } from "./style.mjs";
import { createGameplayPalette } from "../graphics/palette.mjs";
import { TribesWorld } from "../world.mjs";
import { readTribesInterface } from "./interface.mjs";
import { TribesSceneResources } from "./scenes.mjs";

/** Edition-owned resource loading; every restart receives a fresh mutable world. */
export class TribesResources {
    constructor(definition, options) {
        this.definition = definition;
        this.repository = new TribesRepository(definition, options);
        this.styles = new Map();
        this.common = null;
        this.interface = null;
        this.scenes = new TribesSceneResources(this.repository, definition.tables.defaultPalette);
    }

    loadCommon() {
        if (!this.common) {
            this.common = Promise.all([
                this.repository.form("vlemms.dat").then(readLemmingAnimations),
                this.repository.form("intern.dat").then(readSpriteBank),
                this.repository.form("masks.dat").then(readSpriteBank),
            ]).then(([lemmings, internal, masks]) => ({ lemmings, internal, masks }));
            this.common.catch(() => {
                this.common = null;
            });
        }
        return this.common;
    }

    loadInterface() {
        if (!this.interface) {
            const names = ["panel", "icons", "pointer", "font"];
            this.interface = Promise.all(
                names.map((name) => this.repository.read(`${name}.dat`)),
            ).then((files) =>
                readTribesInterface(
                    Object.fromEntries(names.map((name, index) => [name, files[index]])),
                ),
            );
            this.interface.catch(() => {
                this.interface = null;
            });
        }
        return this.interface;
    }

    loadStyle(index) {
        const { tribes, defaultPalette } = this.definition.tables;
        if (!Number.isInteger(index) || !tribes[index])
            return Promise.reject(new RangeError("Unknown Tribes style"));
        if (!this.styles.has(index)) {
            const promise = this.repository
                .form(tribes[index].style)
                .then((form) => readTribesStyle(form, defaultPalette));
            this.styles.set(index, promise);
            promise.catch(() => this.styles.delete(index));
        }
        return this.styles.get(index);
    }

    async loadLevel(number, { mono = false } = {}) {
        if (!Number.isInteger(number) || number < 0 || number > 999)
            throw new RangeError("Invalid Tribes level number");
        const form = await this.repository.form(
            `levels/level${String(number).padStart(3, "0")}.dat`,
        );
        const level = readTribesLevel(form, this.definition.tables.mapSizes);
        const [style, common] = await Promise.all([this.loadStyle(level.style), this.loadCommon()]);
        if (this.repository.destroyed) throw new DOMException("Engine destroyed", "AbortError");
        const palette = createGameplayPalette(
            style.palette,
            this.definition.tables.gameplayColors,
            { mono },
        );
        return new TribesWorld({ level, style, common, palette });
    }

    destroy() {
        this.repository.destroy();
        this.styles.clear();
        this.common = null;
        this.interface = null;
        this.scenes.cache.clear();
    }
}
