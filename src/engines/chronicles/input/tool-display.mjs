const RETENTION = 36;

/** Resident 8504/87ab retains the last tool briefly after the pointer leaves it. */
export class ChroniclesToolDisplay {
    constructor() {
        this.tool = null;
        this.pressed = false;
        this.remaining = 0;
    }

    show(tool, { pressed = false } = {}) {
        const changed = tool.kind !== this.tool?.kind || pressed !== this.pressed;
        const quantityChanged = tool.quantity !== this.tool?.quantity;
        if (changed || quantityChanged) this.remaining = RETENTION;
        this.tool = { kind: tool.kind, quantity: tool.quantity };
        this.pressed = pressed;
        return { changed: changed || quantityChanged, restart: changed };
    }

    clear({ pressed = false, fastForward = false, immediate = false } = {}) {
        if (immediate) this.remaining = 0;
        if (!this.tool && this.pressed === pressed) return { changed: false, restart: false };
        if (this.pressed === pressed && this.remaining > 0) {
            this.remaining -= fastForward ? 1 : 3;
            return { changed: false, restart: false };
        }
        const restart = this.pressed === pressed && pressed;
        this.tool = null;
        this.pressed = pressed;
        return { changed: true, restart };
    }
}
