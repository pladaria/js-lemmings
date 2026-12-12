export const ToolKind = Object.freeze({
    BRICK: 1,
    BOMB: 2,
    SPADE: 3,
    HADOKEN: 4,
    SUCKER: 5,
    UMBRELLA: 6,
    SHIMMY: 7,
    CLOCK: 8,
    SWIM: 9,
    GRENADE: 10,
});

// Original resident DS:4948; overlay 2:2bd0 supplies a stack's starting quantity.
const INITIAL_QUANTITIES = Object.freeze([0, 8, 1, 8, 1, 8, 1, 8, 1, 1, 4]);
const MAX_STACK_QUANTITY = 255;

export function initialToolQuantity(kind) {
    if (!Number.isInteger(kind) || kind < ToolKind.BRICK || kind > ToolKind.GRENADE)
        throw new RangeError(`Unknown Chronicles tool ${kind}`);
    return INITIAL_QUANTITIES[kind];
}

/** A native tool stack replaces the original linked inventory nodes and placed-object pointers. */
export class ChroniclesToolStack {
    constructor(kind, quantity = initialToolQuantity(kind)) {
        initialToolQuantity(kind);
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_STACK_QUANTITY)
            throw new RangeError("Invalid Chronicles tool quantity");
        this.kind = kind;
        this.quantity = quantity;
        this.removed = false;
        this.reservedBy = null;
        this.holder = null;
    }

    /** Resident fae3 removes an exhausted stack after consuming exactly one use. */
    consume() {
        if (this.removed) return false;
        if (--this.quantity === 0) {
            this.removed = true;
            this.reservedBy = this.holder = null;
        }
        return true;
    }

    /** Resident f9b9 combines only matching tools and caps their combined quantity at 255. */
    merge(other) {
        if (other === this || this.removed || other.removed || other.kind !== this.kind)
            return false;
        this.quantity = Math.min(MAX_STACK_QUANTITY, this.quantity + other.quantity);
        other.quantity = 0;
        other.removed = true;
        other.reservedBy = other.holder = null;
        return true;
    }
}
