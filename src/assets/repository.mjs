import { readArchive } from "./archive.mjs";
import { GraphicsSet, readGround } from "./ground.mjs";

export class AssetRepository {
    #cache = new Map();

    constructor(baseURL = new URL("../../assets/", import.meta.url)) {
        this.baseURL = baseURL;
    }

    async read(name) {
        const response = await fetch(new URL(name, this.baseURL));
        if (!response.ok) throw new Error(`Unable to read ${name} (HTTP ${response.status})`);
        return new Uint8Array(await response.arrayBuffer());
    }

    async loadGraphicsSet(id) {
        if (!Number.isInteger(id) || id < 0 || id > 4) throw new Error("Invalid VGA graphics set");
        if (!this.#cache.has(id)) {
            const pending = Promise.all([
                this.read(`ground${id}o.dat`),
                this.read(`vgagr${id}.dat`),
            ]).then(
                ([metadata, archive]) =>
                    new GraphicsSet(readGround(metadata), readArchive(archive)),
            );
            this.#cache.set(id, pending);
            pending.catch(() => this.#cache.delete(id));
        }
        return this.#cache.get(id);
    }
}
