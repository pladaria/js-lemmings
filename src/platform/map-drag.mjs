/** Pointer capture and centroid panning, independent of simulation and rendering cadence. */
export class MapDrag {
    constructor(
        canvas,
        { enabled, position, getView, setView, limits, releasePointer, canPan = () => true, onTap },
    ) {
        Object.assign(this, {
            canvas,
            enabled,
            position,
            getView,
            setView,
            limits,
            releasePointer,
            canPan,
            onTap,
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
        const touch = event.pointerType === "touch";
        if (this.active && (!touch || !this.touches.size)) return true;
        const point = this.position(event);
        if (!point || point.x < 0 || point.x >= 320 || point.y < 0 || point.y >= 200) return false;
        if (point.y >= 160 && !(touch && this.touches.size)) return false;
        const middle = !touch && event.button === 1 && Boolean(event.buttons & 4);
        if (!touch && !middle && !(event.button === 0 && event.buttons & 1)) return false;

        // Keep tracking an action touch so a second finger can still pan by the centroid.
        if (touch) {
            this.touches.set(event.pointerId, point);
            this.canvas.setPointerCapture(event.pointerId);
            if (this.touches.size >= 2) {
                this.suppressed = true;
                this.rebaseTouch();
                return true;
            }
        }
        // Only the initial hit matters. Crossing a lemming during a drag never assigns a skill.
        if (!middle && !this.canPan()) return false;
        this.drag = {
            pointerId: event.pointerId,
            buttonMask: middle ? 4 : 1,
            point,
            view: { ...this.getView() },
            tap: !middle,
        };
        if (!touch) this.canvas.setPointerCapture(event.pointerId);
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
            if (this.drag) this.scroll(this.touchCenter());
        } else if (event.buttons & this.drag.buttonMask) this.scroll(point);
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
                ? { point: this.touchCenter(), view: { ...this.getView() } }
                : null;
    }

    scroll(point) {
        const { drag } = this,
            bounds = this.limits();
        // Ignore subpixel jitter on a tap, keeping the initial point for the next move.
        if (drag.tap && Math.hypot(point.x - drag.point.x, point.y - drag.point.y) < 0.5) return;
        drag.tap = false;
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
        const { pointerId } = event;
        const { drag } = this;
        if (this.touches.delete(pointerId)) {
            this.rebaseTouch();
            if (!this.touches.size) this.suppressed = false;
        } else if (drag?.pointerId === pointerId) {
            if (event.type === "pointerup" && event.buttons & drag.buttonMask) return;
            this.drag = null;
        } else return;
        this.release(pointerId);
        if (drag?.tap && event.type === "pointerup" && this.onTap && this.enabled()) {
            const point = this.position(event);
            if (point && Math.hypot(point.x - drag.point.x, point.y - drag.point.y) < 0.5)
                this.onTap(drag.point);
        }
    }

    cancel() {
        const pointers = [...this.touches.keys()];
        if (!pointers.length && this.drag) pointers.push(this.drag.pointerId);
        this.touches.clear();
        this.drag = null;
        this.suppressed = false;
        for (const pointerId of pointers) this.release(pointerId);
    }
}
