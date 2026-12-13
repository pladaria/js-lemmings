/** Native viewport coordinates; landscape storage and animation positions remain world pixels. */
export class ChroniclesViewport {
    constructor(level, width = 320, height = 160) {
        this.width = width;
        this.height = height;
        this.maxX = Math.max(0, level.width - width);
        this.maxY = Math.max(0, level.height - height);
        this.moveTo(level.startX, level.startY);
    }

    moveTo(x, y) {
        this.x = Math.min(this.maxX, Math.max(0, Math.round(x)));
        this.y = Math.min(this.maxY, Math.max(0, Math.round(y)));
    }

    moveBy(dx, dy) {
        this.moveTo(this.x + dx, this.y + dy);
    }
}
