export const WORLD_WIDTH = 1664;
export const WORLD_HEIGHT = 160;
/** Indexed pixels and a separate collision plane, both directly addressable. */
export class Terrain {
    constructor(width = WORLD_WIDTH, height = WORLD_HEIGHT) {
        this.width = width;
        this.height = height;
        this.colors = new Uint8Array(width * height);
        this.solid = new Uint8Array(width * height);
        this.revision = 0;
    }
    contains(x, y) {
        return x >= 0 && x < this.width && y >= 0 && y < this.height;
    }
    has(x, y) {
        return this.contains(x, y) && this.solid[y * this.width + x] !== 0;
    }
    get(x, y) {
        return this.contains(x, y) ? this.colors[y * this.width + x] : 0;
    }
    set(x, y, color, solid = color !== 0) {
        if (!this.contains(x, y)) return;
        const i = y * this.width + x;
        if (this.colors[i] === color && this.solid[i] === Number(solid)) return;
        this.colors[i] = color;
        this.solid[i] = Number(solid);
        this.revision++;
    }
    eraseMask(mask, x, y) {
        let removed = 0;
        for (let py = 0; py < mask.height; py++)
            for (let px = 0; px < mask.width; px++)
                if (mask.pixels[py * mask.width + px]) {
                    if (this.has(x + px, y + py)) removed++;
                    this.set(x + px, y + py, 0, false);
                }
        return removed;
    }
    eraseRow(x, y, width) {
        let removed = 0;
        for (let dx = 0; dx < width; dx++) {
            if (this.has(x + dx, y)) removed++;
            this.set(x + dx, y, 0, false);
        }
        return removed;
    }
    stamp(bitmap, x, y, palette, { erase = false, behind = false, flip = false } = {}) {
        const colors = new Map(palette.map((c, i) => [c.join(","), i]));
        for (let py = 0; py < bitmap.height; py++)
            for (let px = 0; px < bitmap.width; px++) {
                const p = ((flip ? bitmap.height - 1 - py : py) * bitmap.width + px) * 4;
                if (!bitmap.rgba[p + 3] || (behind && this.has(x + px, y + py))) continue;
                const index = colors.get(Array.from(bitmap.rgba.subarray(p, p + 3)).join(",")) ?? 8;
                this.set(x + px, y + py, erase ? 0 : index, !erase);
            }
    }
}
