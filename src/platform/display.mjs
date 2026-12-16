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
        this.ratioSelect = controls.querySelector("[name=gameAspectRatio]");
        if (this.ratioSelect) {
            this.listen(this.ratioSelect, "change", () =>
                this.graphicsGame?.setAspectRatio(this.ratioSelect.value),
            );
        }
        for (const input of controls.querySelectorAll("input[type=checkbox]")) {
            if (input.name === "enhancedGraphics") {
                this.graphicsInput = input;
                this.listen(input, "change", () =>
                    this.graphicsGame?.setEnhancedGraphics(input.checked),
                );
                continue;
            }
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
        let dismissing = false;
        this.listen(
            document,
            "pointerdown",
            (event) => {
                const outside = event.target === controls || !controls.contains(event.target);
                dismissing = !this.panel.hidden && outside;
                if (!dismissing) return;
                event.preventDefault();
                event.stopPropagation();
                // Keep moves and release off the canvas even after the panel disappears.
                controls.setPointerCapture(event.pointerId);
                this.setOpen(false);
                if (!this.canvas.hidden) this.canvas.focus();
            },
            true,
        );
        this.listen(
            document,
            "click",
            (event) => {
                // Touch can synthesize a click on the underlying link after pointer capture ends.
                if (!dismissing || event.detail === 0) return;
                dismissing = false;
                event.preventDefault();
                event.stopPropagation();
            },
            true,
        );
        this.listen(controls, "pointerup", (event) => {
            if (event.target === controls) event.stopPropagation();
        });
        this.listen(controls, "contextmenu", (event) => {
            if (event.target === controls) event.preventDefault();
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
        this.setCanvas(canvas, false);
    }
    setGraphicsControl(game) {
        this.graphicsGame = game;
        if (this.ratioSelect) {
            this.ratioSelect.parentElement.hidden = !game?.setAspectRatio;
            if (game?.setAspectRatio) this.ratioSelect.value = game.aspectRatio;
        }
        if (!this.graphicsInput) return;
        this.graphicsInput.parentElement.hidden = !game;
        if (game) this.graphicsInput.checked = game.enhancedGraphics;
    }
    setCanvas(canvas, webgl) {
        this.setGraphicsControl(null);
        this.canvas = canvas;
        this.webgl = webgl;
        for (const input of this.controls.querySelectorAll("input[type=checkbox]")) {
            if (Object.hasOwn(this.settings, input.name) && input.parentElement)
                input.parentElement.hidden = webgl;
        }
        this.observer.disconnect();
        this.observer.observe(canvas, { attributes: true, attributeFilter: ["width", "height"] });
        this.resize();
    }
    listen(target, event, callback, options) {
        target.addEventListener(event, callback, options);
        this.listeners.push(() => target.removeEventListener(event, callback, options));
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
            this.webgl ? {} : this.settings,
        );
        this.canvas.style.width = `${size.width}px`;
        this.canvas.style.height = `${size.height}px`;
        if (!this.webgl) {
            this.effect?.setEnabled(this.settings.crtEffect);
            this.effect?.resize();
        }
        this.onResize();
    }
    destroy() {
        this.observer.disconnect();
        for (const remove of this.listeners) remove();
    }
}
