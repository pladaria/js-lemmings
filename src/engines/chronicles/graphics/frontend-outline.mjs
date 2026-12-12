/** FRONT DAT files contain signed coordinate pairs followed by equally sized unused storage. */
export function readFrontendOutline(bytes) {
    if (!bytes.length || bytes.length % 8) throw new RangeError("Invalid frontend outline");
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return Int16Array.from({ length: bytes.length / 4 }, (_, index) =>
        view.getInt16(index * 2, true),
    );
}

export function drawFrontendOutline(target, points, color) {
    for (let index = 0; index < points.length; index += 2) {
        const x = points[index],
            y = points[index + 1];
        if (x >= 0 && y >= 0 && x < target.width && y < target.height)
            target.pixels[y * target.width + x] = color;
    }
}

export const TITLE_OUTLINES = Object.freeze({
    map: "door",
    exit: "exit",
    slots: "paper",
    tutorial: "idol",
    classic: "classic",
    shadow: "shadow",
    egyptian: "egypt",
    options: "bongo",
});

export function mapOutlineName(tribe, large) {
    return (
        large
            ? { 0: "ark", 3: "one", 2: "two", 1: "three" }
            : { 0: "map4", 3: "map1", 2: "map2", 1: "map3" }
    )[tribe ?? 0];
}

export function titleOutlineColor(action) {
    return ["classic", "shadow", "egyptian"].includes(action) ? 255 : 232;
}

/** Retain the original capture/show/restore cadence across the two presentation pages. */
export class ChroniclesHoverOutline {
    constructor({ animation = null, colorFor = titleOutlineColor } = {}) {
        this.animation = animation;
        this.colorFor = colorFor;
        this.page = this.ownerPage = 0;
        this.ready = true;
        this.pending = this.visible = null;
        this.pages = [null, null];
    }

    step(target, { suppressed = false } = {}) {
        this.page = 1 - this.page;
        if (this.animation) this.animation.color = this.animation.color === 61 ? 49 : 61;
        if (suppressed) this.pending = target = null;
        if (this.pending !== null) {
            if (this.ready) {
                this.ownerPage = this.page;
                this.ready = false;
                this.pages[this.page] = {
                    target: this.pending,
                    color: this.animation?.color ?? this.colorFor(this.pending),
                };
            }
        } else if (this.page === this.ownerPage && !this.ready) {
            this.pages[this.page] = null;
            this.ready = true;
        }
        this.visible = this.pages[this.page];
        // DOS tests the pointer after drawing, only on the page owning the captured outline.
        if (this.page === this.ownerPage)
            this.pending = this.pending !== null && target != null ? null : (target ?? null);
    }
}
