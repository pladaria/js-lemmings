import { MapDrag } from "../../../platform/map-drag.mjs";
import { WheelScroll } from "../../../platform/wheel-scroll.mjs";

/** Browser adaptation owns captures/listeners; the level retains all logical action state. */
export class ChroniclesBrowserInput {
    constructor(canvas, { getSession, effect = null, unlockAudio = null, onKey = null }) {
        Object.assign(this, { canvas, getSession, effect, unlockAudio, onKey });
        this.listeners = [];
        this.destroyed = false;
        this.primaryPointer = this.fastPointer = null;
        this.pointerClient = null;
        this.originalCursor = canvas.style.cursor;
        const getView = () => this.getSession().viewport;
        const setView = ({ x, y }) => this.getSession().viewport.moveTo(x, y);
        const limits = () => {
            const view = this.getSession().viewport;
            return { left: 0, right: view.maxX, top: 0, bottom: view.maxY };
        };
        this.drag = new MapDrag(canvas, {
            enabled: () => this.enabled(),
            position: (event) => this.position(event),
            canPan: () => this.getSession().input.canPan(),
            onTap: (point) => this.getSession().input.tapField(point),
            getView,
            setView,
            limits,
            releasePointer: (id) => this.releaseCapture(id),
        });
        this.wheel = new WheelScroll(canvas, { getView, setView, limits });
        this.install();
    }

    enabled() {
        const session = this.getSession();
        return !this.destroyed && session && !session.world.finished;
    }

    listen(target, event, callback, options) {
        if (!target) return;
        target.addEventListener(event, callback, options);
        this.listeners.push(() => target.removeEventListener(event, callback, options));
    }

    position(event) {
        const bounds = this.canvas.getBoundingClientRect();
        if (!event || !bounds.width || !bounds.height) return null;
        const x = (event.clientX - bounds.left) / bounds.width;
        const y = (event.clientY - bounds.top) / bounds.height;
        const point = this.effect?.sourcePoint(x, y) ?? { x, y };
        return { x: point.x * 320, y: point.y * 200 };
    }

    move(event) {
        this.pointerClient = event ? { clientX: event.clientX, clientY: event.clientY } : null;
        const point = this.position(this.pointerClient);
        const inside = point && point.x >= 0 && point.x < 320 && point.y >= 0 && point.y < 200;
        this.canvas.style.cursor = this.enabled() && inside ? "none" : "default";
        this.getSession()?.input.move(inside ? point : null);
        return inside ? point : null;
    }

    releaseCapture(id) {
        if (this.primaryPointer === id || this.fastPointer === id || this.drag.ownsPointer(id))
            return;
        if (this.canvas.hasPointerCapture(id)) this.canvas.releasePointerCapture(id);
    }

    syncRight(event) {
        if (event.pointerType === "touch") return;
        const held = Boolean(event.buttons & 2);
        if (
            held &&
            this.fastPointer === null &&
            this.enabled() &&
            this.getSession().input.pointer
        ) {
            this.fastPointer = event.pointerId;
            this.getSession().input.press(2);
            this.canvas.setPointerCapture(event.pointerId);
        } else if (!held && this.fastPointer === event.pointerId) {
            this.fastPointer = null;
            this.getSession()?.input.release(2);
            this.releaseCapture(event.pointerId);
        }
    }

    beginPrimary(event) {
        if (this.primaryPointer !== null || !this.getSession()?.input.pointer) return;
        this.primaryPointer = event.pointerId;
        this.getSession().input.press(0);
        this.canvas.setPointerCapture(event.pointerId);
    }

    endPrimary(event, { cancelled = false } = {}) {
        if (this.primaryPointer === null || this.primaryPointer !== event.pointerId) return;
        this.primaryPointer = null;
        this.getSession()?.input.release(0, { cancelled: cancelled || this.drag.panning });
        this.releaseCapture(event.pointerId);
    }

    install() {
        this.listen(this.canvas, "pointerenter", (event) => this.move(event));
        this.listen(this.canvas, "pointerleave", () => this.move(null));
        this.listen(this.canvas, "pointerdown", (event) => {
            if (!this.enabled()) return;
            event.preventDefault();
            this.unlockAudio?.();
            this.canvas.focus();
            this.move(event);
            this.syncRight(event);
            this.drag.start(event);
            if (this.drag.panning) this.endPrimary({ pointerId: this.primaryPointer });
            else if (event.pointerType === "touch" || event.button === 0) this.beginPrimary(event);
        });
        this.listen(this.canvas, "pointermove", (event) => {
            this.move(event);
            this.syncRight(event);
            if (!this.enabled()) return;
            if (
                event.pointerType !== "touch" &&
                !this.drag.active &&
                ((event.button === 1 && event.buttons & 4) ||
                    (event.button === 0 && (event.buttons & 3) === 3))
            )
                this.drag.start(event);
            if (this.drag.active) this.drag.move(event);
            if (!this.drag.panning && event.button === 0 && event.buttons & 1)
                this.beginPrimary(event);
            if (event.pointerType !== "touch" && !(event.buttons & 1)) this.endPrimary(event);
        });
        this.listen(this.canvas, "pointerup", (event) => {
            this.move(event);
            this.syncRight(event);
            this.endPrimary(event);
            this.drag.end(event);
            if (event.pointerType === "touch") this.move(null);
        });
        const lost = (event) => {
            if (this.fastPointer === event.pointerId) {
                this.fastPointer = null;
                this.getSession()?.input.release(2);
            }
            this.endPrimary(event, { cancelled: true });
            this.drag.end(event);
            if (event.pointerType === "touch") this.move(null);
        };
        this.listen(this.canvas, "pointercancel", lost);
        this.listen(this.canvas, "lostpointercapture", lost);
        this.listen(
            this.canvas,
            "wheel",
            (event) => {
                if (!this.enabled()) return;
                event.preventDefault();
                this.wheel.scroll(event);
            },
            { passive: false },
        );
        this.listen(this.canvas, "contextmenu", (event) => {
            if (this.enabled()) event.preventDefault();
        });
        this.listen(this.canvas, "keydown", (event) => {
            if (!this.enabled()) return;
            if (this.onKey) this.onKey(event, this.getSession());
            else this.getSession().input.key(event);
        });
        const view = this.canvas.ownerDocument?.defaultView ?? globalThis.window;
        this.listen(view, "blur", () => this.cancel());
        this.listen(view, "resize", () => this.move(this.pointerClient));
    }

    cancel() {
        const ids = [this.primaryPointer, this.fastPointer].filter((id) => id !== null);
        this.primaryPointer = this.fastPointer = null;
        this.getSession()?.input.resetHeld();
        this.drag.cancel();
        this.wheel.reset();
        for (const id of ids) this.releaseCapture(id);
    }

    destroy() {
        if (this.destroyed) return;
        this.destroyed = true;
        for (const remove of this.listeners.splice(0)) remove();
        this.cancel();
        this.canvas.style.cursor = this.originalCursor;
    }
}
