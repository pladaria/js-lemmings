/** JSON persistence shared by the launcher, browser settings and game engines. */
export class JsonStore {
    constructor(key, { storage, legacyKey = null } = {}) {
        this.key = key;
        this.legacyKey = legacyKey;
        this.legacy = false;
        try {
            this.storage = storage ?? globalThis.localStorage;
        } catch {
            // Browser privacy settings may deny access to localStorage itself.
        }
    }
    read() {
        this.legacy = false;
        try {
            let saved = this.storage?.getItem(this.key);
            if (saved == null && this.legacyKey) {
                saved = this.storage?.getItem(this.legacyKey);
                this.legacy = saved != null;
            }
            return saved == null ? null : JSON.parse(saved);
        } catch {
            return null;
        }
    }
    save(value) {
        try {
            this.storage?.setItem(this.key, JSON.stringify(value));
        } catch {
            // Storage failures must not interrupt a running game.
        }
    }
}
