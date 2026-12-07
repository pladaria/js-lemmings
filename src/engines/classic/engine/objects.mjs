export const Trigger = Object.freeze({
    NONE: 0,
    EXIT: 1,
    TURN_LEFT: 2,
    TURN_RIGHT: 3,
    TRAP: 4,
    WATER: 5,
    FIRE: 6,
    ONE_WAY_LEFT: 7,
    ONE_WAY_RIGHT: 8,
    STEEL: 9,
    BLOCKER: 10,
});
/** DOS interactions are quantized to four-pixel cells; visuals remain pixel based. */
export class InteractionMap {
    constructor(width = 1664, height = 160) {
        this.columns = Math.ceil(width / 4);
        this.rows = Math.ceil(height / 4);
        this.types = new Uint8Array(this.columns * this.rows);
        this.owners = new Int16Array(this.types.length).fill(-1);
    }
    index(x, y) {
        const cx = Math.floor(x / 4),
            cy = Math.floor(y / 4);
        return cx < 0 || cx >= this.columns || cy < 0 || cy >= this.rows
            ? -1
            : cy * this.columns + cx;
    }
    at(x, y) {
        const i = this.index(x, y);
        return { type: i < 0 ? Trigger.NONE : this.types[i], owner: i < 0 ? -1 : this.owners[i] };
    }
    rectangle(rect, type, owner = -1) {
        for (let y = rect.y; y < rect.y + rect.height; y += 4)
            for (let x = rect.x; x < rect.x + rect.width; x += 4) {
                const i = this.index(x, y);
                if (i < 0) continue;
                this.types[i] = type;
                this.owners[i] = owner;
            }
    }
    placeBlocker(lemming) {
        const left = Math.floor((lemming.x - 4) / 4) * 4,
            top = Math.floor((lemming.y - 6) / 4) * 4;
        const cells = [];
        for (let row = 0; row < 3; row++)
            for (let col = 0; col < 3; col++) {
                const i = this.index(left + col * 4, top + row * 4);
                if (i < 0) continue;
                if (
                    [Trigger.TURN_LEFT, Trigger.TURN_RIGHT, Trigger.BLOCKER].includes(this.types[i])
                )
                    return false;
                cells.push({
                    index: i,
                    type: this.types[i],
                    owner: this.owners[i],
                    replacement: [Trigger.TURN_LEFT, Trigger.BLOCKER, Trigger.TURN_RIGHT][col],
                });
            }
        for (const c of cells) {
            this.types[c.index] = c.replacement;
            this.owners[c.index] = -1;
        }
        lemming.blockerCells = cells;
        return true;
    }
    removeBlocker(lemming) {
        for (const c of lemming.blockerCells ?? []) {
            this.types[c.index] = c.type;
            this.owners[c.index] = c.owner;
        }
        lemming.blockerCells = null;
    }
}
export class LevelObject {
    constructor(instance, graphic) {
        Object.assign(this, instance);
        this.graphic = graphic;
        this.frame = graphic.initialFrame;
        this.animating = !!(graphic.animationFlags & 2);
        this.once = !!(graphic.animationFlags & 1);
        this.entrance = instance.id === 1;
    }
    get trigger() {
        const r = this.graphic.trigger;
        return {
            x: Math.floor(this.x / 4) * 4 + r.x,
            y: Math.floor(this.y / 4) * 4 + r.y,
            width: r.width,
            height: r.height,
            type: r.type,
        };
    }
    activate() {
        if (this.animating) return false;
        this.animating = true;
        return true;
    }
    tick(entrancesOpen) {
        if (!this.animating || (this.entrance && !entrancesOpen)) return;
        if (++this.frame === this.graphic.frameCount) {
            this.frame = 0;
            if (this.once) this.animating = false;
        }
    }
}
