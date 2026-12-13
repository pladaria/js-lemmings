/** Original data resources, cached for one engine lifetime and cancelled when it ends. */
export class ChroniclesRepository {
    constructor(base, { fetch: fetchResource = globalThis.fetch } = {}) {
        this.base = base;
        this.fetch = (...args) => fetchResource(...args);
        this.cache = new Map();
        this.controller = new AbortController();
        this.destroyed = false;
    }

    url(filename) {
        // A sharp is part of several original GUS filenames, not a URL fragment.
        const parts = filename.replaceAll("\\", "/").toLowerCase().split("/");
        if (parts.some((part) => !part || part === "." || part === ".."))
            throw new RangeError("Invalid Chronicles resource path");
        return new URL(parts.map(encodeURIComponent).join("/"), this.base);
    }

    read(filename) {
        if (this.destroyed)
            return Promise.reject(new DOMException("Engine destroyed", "AbortError"));
        const url = this.url(filename),
            key = url.href;
        if (!this.cache.has(key)) {
            const promise = this.fetch(url, { signal: this.controller.signal }).then(
                async (response) => {
                    if (!response.ok)
                        throw new Error(`Unable to load ${filename}: ${response.status}`);
                    const bytes = new Uint8Array(await response.arrayBuffer());
                    if (this.destroyed) throw new DOMException("Engine destroyed", "AbortError");
                    return bytes;
                },
            );
            this.cache.set(key, promise);
            promise.catch(() => {
                if (this.cache.get(key) === promise) this.cache.delete(key);
            });
        }
        return this.cache.get(key);
    }

    destroy() {
        if (this.destroyed) return;
        this.destroyed = true;
        this.controller.abort();
        this.cache.clear();
    }
}
