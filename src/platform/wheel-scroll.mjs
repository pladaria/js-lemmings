const MOUSE_WHEEL_THRESHOLD = 100;
const MOUSE_WHEEL_STEP = 32;
const TRACKPAD_SENSITIVITY = 0.75;
const WHEEL_LINE_PIXELS = 16;

/** Experimental wheel classification and smooth two-axis trackpad scrolling. */
export class WheelScroll {
    constructor(canvas, { getView, setView, limits }) {
        Object.assign(this, { canvas, getView, setView, limits });
        this.reset();
    }

    reset() {
        this.view = null;
    }

    scroll(event) {
        const deltaX = event.deltaX ?? 0;
        const deltaY = event.deltaY ?? 0;
        const camera = this.getView();
        const { left, right, top, bottom } = this.limits();
        const mouseWheel =
            !deltaX && Number.isInteger(deltaY) && Math.abs(deltaY) > MOUSE_WHEEL_THRESHOLD;
        if (mouseWheel) {
            this.reset();
            const distance = Math.sign(deltaY) * MOUSE_WHEEL_STEP;
            if (right > left) this.setView({ x: camera.x + distance, y: camera.y });
            else this.setView({ x: camera.x, y: camera.y + distance });
            return;
        }

        const bounds = this.canvas.getBoundingClientRect();
        if (!bounds.width || !bounds.height) return;
        // Compare coordinates rather than object identity: engines may return fresh view snapshots.
        if (
            !this.view ||
            Math.round(this.view.x) !== camera.x ||
            Math.round(this.view.y) !== camera.y
        ) {
            this.view = { ...camera };
        }
        const linePixels = event.deltaMode === 1 ? WHEEL_LINE_PIXELS : 1;
        const unitX = event.deltaMode === 2 ? bounds.width : linePixels;
        const unitY = event.deltaMode === 2 ? bounds.height : linePixels;
        const scaleX = (this.canvas.width / bounds.width) * TRACKPAD_SENSITIVITY;
        const scaleY = (this.canvas.height / bounds.height) * TRACKPAD_SENSITIVITY;
        // Wheel deltas follow the browser's scroll direction, including natural scrolling on macOS.
        this.view.x = Math.max(left, Math.min(right, this.view.x + deltaX * unitX * scaleX));
        this.view.y = Math.max(top, Math.min(bottom, this.view.y + deltaY * unitY * scaleY));
        this.setView(this.view);
    }
}
