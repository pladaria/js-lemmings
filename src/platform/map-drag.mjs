import { RULES } from "../engine/rules.mjs";

export class MapDrag {
    constructor(canvas, { enabled, position, getView, setView, releasePointer }) {
        this.canvas = canvas;
        this.enabled = enabled;
        this.position = position;
        this.getView = getView;
        this.setView = setView;
        this.releasePointer = releasePointer;
        this.touches = new Map();
        this.drag = null;
    }
    get active() {
        return this.drag !== null || this.touches.size > 0;
    }
    ownsPointer(pointerId) {
        return this.touches.has(pointerId) || this.drag?.pointerId === pointerId;
    }
    start(event) {
        const point = this.position(event);
        if (
            !this.enabled() ||
            !point ||
            point.x < 0 ||
            point.x >= this.canvas.width ||
            point.y < 0 ||
            point.y >= this.canvas.height ||
            (point.y >= 160 && !(event.pointerType === "touch" && this.touches.size))
        )
            return false;
        if (event.pointerType === "touch") {
            if (this.drag?.kind === "mouse") return true;
            this.touches.set(event.pointerId, {
                x: event.clientX,
            });
            this.canvas.setPointerCapture(event.pointerId);
            if (this.touches.size >= 2) {
                this.drag = { kind: "touch", x: this.touchCenter(), view: this.getView() };
            }
            return true;
        }
        if (this.touches.size || this.drag) return true;
        if (event.button !== 1 || !(event.buttons & 4)) return false;
        this.drag = {
            kind: "mouse",
            pointerId: event.pointerId,
            x: event.clientX,
            view: this.getView(),
        };
        this.canvas.setPointerCapture(event.pointerId);
        return true;
    }
    move(event) {
        const touch = this.touches.get(event.pointerId);
        if (!touch && this.drag?.pointerId !== event.pointerId) return false;
        if (!this.enabled()) {
            this.cancel();
            return true;
        }
        event.preventDefault();
        if (touch) {
            touch.x = event.clientX;
            if (this.drag?.kind === "touch") this.scroll(this.touchCenter());
        } else if (event.buttons & 4) this.scroll(event.clientX);
        else this.end(event);
        return true;
    }
    touchCenter() {
        let x = 0;
        for (const touch of this.touches.values()) x += touch.x;
        return x / this.touches.size;
    }
    scroll(x) {
        const width = this.canvas.getBoundingClientRect().width;
        if (width <= 0) return;
        const drag = this.drag;
        // Accumulate fractional movement before the camera rounds to a game pixel.
        drag.view = Math.max(
            RULES.minimumViewX,
            Math.min(RULES.maximumViewX, drag.view + ((drag.x - x) * this.canvas.width) / width),
        );
        drag.x = x;
        this.setView(drag.view);
    }
    end(event) {
        const touch = this.touches.get(event.pointerId);
        if (touch) {
            this.touches.delete(event.pointerId);
            this.drag =
                this.touches.size >= 2
                    ? { kind: "touch", x: this.touchCenter(), view: this.getView() }
                    : null;
            this.releasePointer(event.pointerId);
            return;
        }
        if (this.drag?.pointerId !== event.pointerId) return;
        if (event.type === "pointerup" && event.buttons & 4) return;
        this.drag = null;
        this.releasePointer(event.pointerId);
    }
    cancel() {
        const pointers = [...this.touches.keys()];
        if (this.drag?.kind === "mouse") pointers.push(this.drag.pointerId);
        this.touches.clear();
        this.drag = null;
        for (const pointerId of pointers) this.releasePointer(pointerId);
    }
}
