import { JsonStore } from "./storage.mjs";

const STORAGE_KEY = "js-lemmings.settings";

export function canvasDisplaySize(width, height, availableWidth, availableHeight, settings) {
    const aspect = settings.aspectRatio ? 4 / 3 : width / height;
    let scale = Math.min(availableWidth / width, (availableHeight * aspect) / width);
    // On windows smaller than the native image, fit the entire image rather than crop it.
    if (settings.integerScale && scale >= 1) scale = Math.floor(scale);
    return { width: width * scale, height: (width * scale) / aspect };
}

export class CanvasDisplay {
    constructor(canvas, controls, onResize = () => {}, effect = null) {
        this.canvas = canvas;
        this.controls = controls;
        this.onResize = onResize;
        this.effect = effect;
        this.settings = {
            aspectRatio: false,
            integerScale: false,
            crtEffect: true,
        };
        this.listeners = [];
        try {
            this.store = new JsonStore(STORAGE_KEY, { legacyKey: "lemmings.vga.display.v1" });
            const saved = this.store.read();
            for (const key of Object.keys(this.settings)) {
                if (typeof this.settings[key] === "boolean" && typeof saved?.[key] === "boolean")
                    this.settings[key] = saved[key];
            }
            if (typeof saved?.crtEffect !== "boolean" && typeof saved?.crtCurvature === "boolean")
                this.settings.crtEffect = saved.crtCurvature;
            if (this.store.legacy) this.store.save(this.settings);
        } catch {
            // Display options remain usable when storage is unavailable or corrupt.
        }
        this.button = controls.querySelector("button");
        this.panel = controls.querySelector("#display-settings");
        for (const input of controls.querySelectorAll("input")) {
            if (input.name === "fullscreen") {
                this.fullscreenInput = input;
                input.disabled = !document.fullscreenEnabled;
                this.listen(input, "change", () => this.setFullscreen(input.checked));
                continue;
            }
            input.checked = this.settings[input.name];
            this.listen(input, "change", () => {
                this.settings[input.name] = input.checked;
                this.resize();
                try {
                    this.store.save(this.settings);
                } catch {
                    // A storage failure must not interrupt the game.
                }
            });
        }
        this.syncFullscreen();
        this.listen(document, "fullscreenchange", () => {
            this.syncFullscreen();
            this.resize();
        });
        this.listen(this.button, "click", () => this.setOpen(this.panel.hidden));
        this.listen(document, "pointerdown", (event) => {
            if (!controls.contains(event.target)) this.setOpen(false);
        });
        this.listen(controls, "keydown", (event) => {
            // Options must not trigger gameplay shortcuts such as Space or Escape.
            event.stopPropagation();
            if (event.key === "Escape") {
                event.preventDefault();
                this.setOpen(false);
                this.button.focus();
            }
        });
        this.listen(window, "resize", () => this.resize());
        this.observer = new MutationObserver(() => this.resize());
        this.observer.observe(canvas, { attributes: true, attributeFilter: ["width", "height"] });
        this.resize();
    }
    listen(target, event, callback) {
        target.addEventListener(event, callback);
        this.listeners.push(() => target.removeEventListener(event, callback));
    }
    setOpen(open) {
        this.panel.hidden = !open;
        this.button.setAttribute("aria-expanded", String(open));
    }
    syncFullscreen() {
        if (this.fullscreenInput)
            this.fullscreenInput.checked = Boolean(document.fullscreenElement);
    }
    async setFullscreen(enabled) {
        try {
            // Fullscreen requires a user gesture and is never restored from localStorage.
            if (enabled && !document.fullscreenElement)
                await document.documentElement.requestFullscreen();
            else if (!enabled && document.fullscreenElement) await document.exitFullscreen();
        } catch (error) {
            console.warn("Fullscreen unavailable:", error);
        } finally {
            this.syncFullscreen();
        }
    }
    resize() {
        const available = this.canvas.parentElement.getBoundingClientRect();
        const size = canvasDisplaySize(
            this.canvas.width,
            this.canvas.height,
            available.width,
            available.height,
            this.settings,
        );
        this.canvas.style.width = `${size.width}px`;
        this.canvas.style.height = `${size.height}px`;
        this.effect?.setEnabled(this.settings.crtEffect);
        this.effect?.resize();
        this.onResize();
    }
    destroy() {
        this.observer.disconnect();
        for (const remove of this.listeners) remove();
    }
}
