/** Pointer capture and centroid panning, independent of simulation and rendering cadence. */
export class TribesMapDrag {
    constructor(canvas, { enabled, position, getView, setView, limits, releasePointer }) {
        Object.assign(this, {
            canvas,
            enabled,
            position,
            getView,
            setView,
            limits,
            releasePointer,
        });
        this.touches = new Map();
        this.drag = null;
        this.suppressed = false;
    }

    get active() {
        return this.drag !== null || this.touches.size > 0;
    }

    get panning() {
        return this.drag !== null || this.suppressed;
    }

    ownsPointer(pointerId) {
        return this.touches.has(pointerId) || this.drag?.pointerId === pointerId;
    }

    start(event) {
        if (!this.enabled()) return false;
        if (event.pointerType !== "touch" && this.active) return true;
        const point = this.position(event);
        if (!point || point.x < 0 || point.x >= 320 || point.y < 0 || point.y >= 200) return false;
        if (point.y >= 160 && !(event.pointerType === "touch" && this.touches.size)) return false;
        if (event.pointerType === "touch") {
            if (this.drag?.kind === "mouse") return true;
            this.touches.set(event.pointerId, point);
            this.canvas.setPointerCapture(event.pointerId);
            if (this.touches.size >= 2) {
                this.suppressed = true;
                this.rebaseTouch();
            }
            return true;
        }
        if (event.button !== 1 || !(event.buttons & 4)) return false;
        this.drag = {
            kind: "mouse",
            pointerId: event.pointerId,
            point,
            view: { ...this.getView() },
        };
        this.canvas.setPointerCapture(event.pointerId);
        return true;
    }

    move(event) {
        const touch = this.touches.has(event.pointerId);
        if (!touch && this.drag?.pointerId !== event.pointerId) return false;
        if (!this.enabled()) {
            this.cancel();
            return true;
        }
        event.preventDefault();
        const point = this.position(event);
        if (!point) return true;
        if (touch) {
            this.touches.set(event.pointerId, point);
            if (this.drag?.kind === "touch") this.scroll(this.touchCenter());
        } else if (event.buttons & 4) this.scroll(point);
        else this.end(event);
        return true;
    }

    touchCenter() {
        const center = { x: 0, y: 0 };
        for (const point of this.touches.values()) {
            center.x += point.x;
            center.y += point.y;
        }
        center.x /= this.touches.size;
        center.y /= this.touches.size;
        return center;
    }

    rebaseTouch() {
        this.drag =
            this.touches.size >= 2
                ? { kind: "touch", point: this.touchCenter(), view: { ...this.getView() } }
                : null;
    }

    scroll(point) {
        const { drag } = this,
            bounds = this.limits();
        // Keep subpixel movement until the world rounds; clamp it to avoid edge overshoot.
        drag.view.x = Math.max(
            bounds.left,
            Math.min(bounds.right, drag.view.x + drag.point.x - point.x),
        );
        drag.view.y = Math.max(
            bounds.top,
            Math.min(bounds.bottom, drag.view.y + drag.point.y - point.y),
        );
        drag.point = point;
        this.setView(drag.view);
    }

    release(pointerId) {
        if (this.releasePointer) return this.releasePointer(pointerId);
        if (this.canvas.hasPointerCapture(pointerId)) this.canvas.releasePointerCapture(pointerId);
    }

    end(event) {
        if (this.touches.delete(event.pointerId)) {
            this.rebaseTouch();
            if (!this.touches.size) this.suppressed = false;
            this.release(event.pointerId);
        } else if (this.drag?.pointerId === event.pointerId) {
            if (event.type === "pointerup" && event.buttons & 4) return;
            this.drag = null;
            this.release(event.pointerId);
        }
    }

    cancel() {
        const pointers = [...this.touches.keys()];
        if (this.drag?.kind === "mouse") pointers.push(this.drag.pointerId);
        this.touches.clear();
        this.drag = null;
        this.suppressed = false;
        for (const pointerId of pointers) this.release(pointerId);
    }
}
