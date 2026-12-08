import { decodeResource } from "./compression.mjs";
import { readForm } from "./iff.mjs";

/** Original edition resources; the browser never loads executable DOS modules. */
export class TribesRepository {
    constructor(definition, { fetch: fetchResource = globalThis.fetch } = {}) {
        this.base = definition.assetsURL;
        // Browser fetch must be called without the repository as its Window receiver.
        this.fetch = (...args) => fetchResource(...args);
        this.cache = new Map();
        this.abort = new AbortController();
        this.destroyed = false;
    }
    read(filename) {
        if (this.destroyed)
            return Promise.reject(new DOMException("Engine destroyed", "AbortError"));
        const name = filename.replaceAll("\\", "/").toLowerCase();
        if (!this.cache.has(name)) {
            const promise = this.fetch(new URL(name, this.base), {
                signal: this.abort.signal,
            }).then(async (response) => {
                if (!response.ok) throw new Error(`Unable to load ${name}: ${response.status}`);
                return decodeResource(new Uint8Array(await response.arrayBuffer()));
            });
            this.cache.set(name, promise);
            promise.catch(() => this.cache.delete(name));
        }
        return this.cache.get(name);
    }
    async form(filename) {
        return readForm(await this.read(filename));
    }
    destroy() {
        if (this.destroyed) return;
        this.destroyed = true;
        this.abort.abort();
        this.cache.clear();
    }
}
