export class Surface {
    constructor(width, height) {
        this.width = width;
        this.height = height;
        this.rgba = new Uint8ClampedArray(width * height * 4);
        this.clear();
    }
    clear() {
        this.rgba.fill(0);
        for (let i = 3; i < this.rgba.length; i += 4) this.rgba[i] = 255;
    }
    pixel(x, y, color) {
        if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
        const i = (y * this.width + x) * 4;
        this.rgba.set(color, i);
        this.rgba[i + 3] = 255;
    }
    rect(x, y, width, height, color) {
        for (let py = Math.max(0, y); py < Math.min(this.height, y + height); py++)
            for (let px = Math.max(0, x); px < Math.min(this.width, x + width); px++)
                this.pixel(px, py, color);
    }
    draw(
        image,
        x,
        y,
        {
            flip = false,
            shadow = false,
            terrain = null,
            terrainX = 0,
            onlyTerrain = false,
            behind = false,
        } = {},
    ) {
        x = Math.round(x);
        y = Math.round(y);
        for (let py = 0; py < image.height; py++)
            for (let px = 0; px < image.width; px++) {
                const p = ((flip ? image.height - 1 - py : py) * image.width + px) * 4;
                if (!image.rgba[p + 3]) continue;
                const solid = terrain?.has(terrainX + x + px, y + py);
                if ((onlyTerrain && !solid) || (behind && solid)) continue;
                this.pixel(x + px, y + py, shadow ? [12, 0, 16] : image.rgba.subarray(p, p + 3));
            }
    }
}
