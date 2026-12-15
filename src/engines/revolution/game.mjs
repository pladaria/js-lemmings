import { Simulation } from "./simulation.mjs";
import { actorFiles, readActors, readImpact, readSceneryAssets } from "./resources/sprites.mjs";
import { recordRescue } from "./progress.mjs";
import { readLevel, readLevelMap, COLUMNS } from "./resources/level.mjs";
import {
    RevolutionRenderer,
    renderSize,
    VIEW_DISTANCE,
    perspective,
} from "./rendering/renderer.mjs";

async function fetchResource(url, signal) {
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error("Cannot load " + url + " (" + response.status + ")");
    return response;
}

// The Windows camera uses a 640 x 480 reference viewport (0045c67c).
const VIEWPORT_HEIGHT = 480;
const ZOOM_MARGIN_Y = 130;
const ZOOM_RANGE_X = 320 - 230;
const MIN_HEIGHT = -10.5;
const MAX_HEIGHT = 47.5;
const clamp = (x, low, high) => Math.max(low, Math.min(x, high));

async function loadBundle(url, signal) {
    const response = await fetchResource(url, signal);
    const stream = response.body.pipeThrough(new DecompressionStream("gzip"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
}

export class RevolutionGame {
    constructor(canvas, { definition, onExit, onError }) {
        this.canvas = canvas;
        this.definition = definition;
        this.onExit = onExit;
        this.onError = onError;
        this.lifecycle = new AbortController();
        this.keys = new Set();
    }
    listen(target, type, callback) {
        target.addEventListener(type, callback, { signal: this.lifecycle.signal });
    }
    async start() {
        const { width, height } = renderSize(this.definition.graphics);
        this.canvas.width = width;
        this.canvas.height = height;
        const { assetsURL } = this.definition;
        const { signal } = this.lifecycle;
        const [map, sheets, impact, scenery] = await Promise.all([
            fetchResource(new URL("levelmap.dat", assetsURL), signal).then((response) =>
                response.arrayBuffer(),
            ),
            loadBundle(new URL(actorFiles[0], assetsURL), signal),
            loadBundle(new URL("impact.gz", assetsURL), signal),
            loadBundle(new URL("scenery.gz", assetsURL), signal),
        ]);
        this.impact = readImpact(impact);
        this.scenery = readSceneryAssets(scenery);
        this.actorBanks = new Map([[0, readActors(sheets)]]);
        this.levels = readLevelMap(new Uint8Array(map));
        if (this.lifecycle.signal.aborted) return;
        this.installInput();
        this.createToolbar();
        await this.openLevel(0);
        if (this.lifecycle.signal.aborted) return;
        this.canvas.parentElement.append(this.hud);
        this.canvas.parentElement.append(this.toolbar);
    }
    createToolbar() {
        const document = this.canvas.ownerDocument;
        const bar = (this.toolbar = document.createElement("div"));
        bar.className = "level-viewer";
        bar.setAttribute("role", "group");
        bar.setAttribute("aria-label", "Revolution controls");
        const button = (label, text, action) => {
            const element = document.createElement("button");
            element.type = "button";
            element.title = label;
            element.setAttribute("aria-label", label);
            element.textContent = text;
            this.listen(element, "click", () => {
                action();
                this.canvas.focus();
            });
            bar.append(element);
        };
        button("Previous level", "‹", () => this.changeLevel(this.index - 1));
        const select = (this.select = document.createElement("select"));
        select.setAttribute("aria-label", "Level");
        for (const [i, { title }] of this.levels.entries()) {
            const option = document.createElement("option");
            option.textContent = i + 1 + " · " + title;
            select.append(option);
        }
        this.listen(select, "change", () => {
            this.changeLevel(select.selectedIndex);
            this.canvas.focus();
        });
        bar.append(select);
        button("Next level", "›", () => this.changeLevel(this.index + 1));
        button("Zoom out", "−", () => this.setZoom(false));
        button("Zoom in", "+", () => this.setZoom(true));
        button("Reset view", "↺", () => this.resetView());
        this.status = document.createElement("span");
        this.status.setAttribute("role", "status");
        bar.append(this.status);
        this.hud = document.createElement("div");
        this.hud.className = "revolution-hud";
        this.info = document.createElement("span");
        this.skillBar = document.createElement("div");
        this.skillBar.className = "revolution-skills";
        this.listen(this.skillBar, "click", (event) => {
            if (!this.simulation?.selectSkill(event.target.value)) return;
            this.canvas.focus();
            this.invalidate();
        });
        this.hud.append(this.skillBar, this.info);
        for (const [text, handler] of [
            ["Pause", () => this.togglePause()],
            ["Restart", () => this.restart()],
        ]) {
            const control = document.createElement("button");
            control.type = "button";
            control.textContent = text;
            if (text === "Pause") this.pauseButton = control;
            this.listen(control, "click", () => {
                handler();
                this.canvas.focus();
            });
            this.hud.append(control);
        }
    }
    togglePause() {
        if (!this.simulation || this.simulation.finished) return;
        this.paused = !this.paused;
        this.pauseButton.textContent = this.paused ? "Resume" : "Pause";
        this.lastFrame = null;
        this.invalidate();
    }
    restart() {
        this.simulation = new Simulation(this.levels[this.index], this.world, this.actors);
        this.hud.hidden = false;
        this.skillBar.replaceChildren();
        if (this.simulation?.skills.size > 1) {
            for (const skill of this.simulation.skills.keys()) {
                const button = this.canvas.ownerDocument.createElement("button");
                button.type = "button";
                button.value = skill;
                this.skillBar.append(button);
            }
        }
        this.paused = false;
        this.lastFrame = null;
        this.pauseButton.textContent = "Pause";
        this.pauseButton.disabled = false;
        this.resetView();
    }
    updateSimulation(dt) {
        const sim = this.simulation;
        if (!sim) return;
        if (!this.paused && (!sim.finished || sim.animating)) {
            const saved = sim.saved;
            sim.advance(dt);
            if (sim.saved !== saved && sim.saved >= sim.level.required)
                recordRescue(this.definition.id, this.index, sim.saved);
            if (!sim.finished || sim.animating) this.invalidate();
        }
        const result =
            sim.saved >= sim.level.required
                ? "Target reached"
                : sim.remaining
                  ? "Level failed"
                  : "Time up";
        for (const button of this.skillBar.children) {
            const skill = button.value;
            const label = skill + " × " + sim.skills.get(skill);
            if (button.textContent !== label) button.textContent = label;
            const selected = String(skill === sim.skill);
            if (button.getAttribute("aria-pressed") !== selected)
                button.setAttribute("aria-pressed", selected);
            if (button.disabled !== sim.finished) button.disabled = sim.finished;
        }
        const status = sim.finished
            ? result
            : sim.skills.size === 1
              ? sim.skill + " × " + sim.stock
              : "";
        const text =
            (status ? status + "   ·   " : "") +
            "Saved " +
            sim.saved +
            "/" +
            sim.level.required +
            "   ·   " +
            Math.floor(sim.remaining / 60) +
            ":" +
            String(sim.remaining % 60).padStart(2, "0");
        if (this.info.textContent !== text) this.info.textContent = text;
        if (this.pauseButton.disabled !== sim.finished) this.pauseButton.disabled = sim.finished;
    }
    changeLevel(index) {
        this.openLevel((index + this.levels.length) % this.levels.length).catch(this.onError);
    }
    async openLevel(index) {
        this.pending?.abort();
        this.pending = new AbortController();
        const { signal } = this.pending;
        const { id } = this.levels[index];
        this.index = this.select.selectedIndex = index;
        this.status.textContent = "Loading…";
        this.simulation = null;
        this.hud.hidden = true;
        try {
            const url = new URL(id + ".gz", this.definition.assetsURL);
            const bytes = await loadBundle(url, signal);
            if (signal.aborted) return;
            const world = readLevel(bytes, id);
            const { hatches, enemies } = world.gameplay;
            const species = new Set([...hatches, ...enemies].map((actor) => actor.species));
            const actors = new Map();
            for (const kind of species) {
                if (!this.actorBanks.has(kind)) {
                    const url = new URL(actorFiles[kind], this.definition.assetsURL);
                    const sprites = await loadBundle(url, signal);
                    if (signal.aborted) return;
                    this.actorBanks.set(kind, readActors(sprites, kind));
                }
                actors.set(kind, this.actorBanks.get(kind));
            }
            this.actors = actors;
            this.world = world;
            this.renderer?.destroy();
            this.renderer = new RevolutionRenderer(
                this.canvas,
                this.world,
                this.actors,
                this.impact,
                this.scenery,
            );
            this.restart();
            this.status.textContent = "";
        } catch (error) {
            if (!signal.aborted) throw error;
        }
    }
    resetView() {
        this.camera = {
            column: this.simulation?.hatches[0].x ?? 80,
            height: 0,
            distance: VIEW_DISTANCE,
        };
        this.invalidate();
    }
    // 00452eb7 frames the cursor once on entry. Express both axes in original
    // pixels so widescreen adds space at the sides without stretching the view.
    setZoom(zoomed, pointer) {
        if (!this.camera) return;
        const distance = zoomed ? VIEW_DISTANCE / 2 : VIEW_DISTANCE;
        if (this.camera.distance === distance) return;
        this.camera.distance = distance;
        this.camera.height = 0;
        if (!zoomed) {
            this.invalidate();
            return;
        }
        let x = 0,
            y = VIEWPORT_HEIGHT / 2;
        if (pointer) {
            const rect = this.canvas.getBoundingClientRect();
            const scale = VIEWPORT_HEIGHT / rect.height;
            x = (pointer.x - rect.left - rect.width / 2) * scale;
            y = (pointer.y - rect.top) * scale;
        }
        const horizontal = clamp(x / ZOOM_RANGE_X, -1, 1);
        const vertical = (y - ZOOM_MARGIN_Y) / (VIEWPORT_HEIGHT - 2 * ZOOM_MARGIN_Y);
        this.move(
            Math.abs(horizontal) < 0.1 ? 0 : horizontal * 30,
            MAX_HEIGHT - (MAX_HEIGHT - MIN_HEIGHT) * vertical,
        );
    }
    move(dx, dy) {
        if (!this.camera) return;
        const c = this.camera;
        c.column = (((c.column + dx) % COLUMNS) + COLUMNS) % COLUMNS;
        // 0045caa3 applies the bounded vertical offset only in the close-up view.
        if (c.distance < VIEW_DISTANCE) c.height = clamp(c.height + dy, MIN_HEIGHT, MAX_HEIGHT);
        this.invalidate();
    }
    installInput() {
        const canvas = this.canvas;
        this.listen(canvas, "webglcontextlost", (event) => {
            event.preventDefault();
            this.renderer = null;
        });
        this.listen(canvas, "webglcontextrestored", () => {
            if (!this.world) return;
            try {
                this.renderer = new RevolutionRenderer(
                    canvas,
                    this.world,
                    this.actors,
                    this.impact,
                    this.scenery,
                );
                this.invalidate();
            } catch (error) {
                this.onError(error);
            }
        });
        this.listen(canvas, "contextmenu", (event) => event.preventDefault());
        this.listen(canvas, "pointerleave", () => {
            this.pointer = null;
        });
        this.listen(canvas, "pointerdown", (event) => {
            if (!event.isPrimary || event.button > 2) return;
            this.pointer = { x: event.clientX, y: event.clientY };
            canvas.focus();
            if (
                event.button === 0 &&
                this.simulation?.assign(
                    this.renderer?.pick(event.clientX, event.clientY, this.simulation),
                )
            ) {
                this.invalidate();
                return;
            }
            canvas.setPointerCapture(event.pointerId);
            this.drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
        });
        this.listen(canvas, "lostpointercapture", () => {
            this.drag = null;
        });
        this.listen(canvas, "pointermove", (event) => {
            if (!event.isPrimary) return;
            this.pointer = { x: event.clientX, y: event.clientY };
            if (this.drag?.id !== event.pointerId || !this.camera) {
                canvas.style.cursor =
                    this.simulation &&
                    this.renderer?.pick(event.clientX, event.clientY, this.simulation)
                        ? "pointer"
                        : "";
                return;
            }
            const scale =
                (2 * (this.camera.distance - 55)) / perspective(1, 1)[1] / canvas.clientHeight;
            this.move(
                (this.drag.x - event.clientX) * scale * 0.75,
                (event.clientY - this.drag.y) * scale,
            );
            this.drag.x = event.clientX;
            this.drag.y = event.clientY;
        });
        this.listen(canvas, "wheel", (event) => {
            event.preventDefault();
            const unit = event.deltaMode === 0 ? 0.08 : 3;
            if (event.deltaX) this.move(event.deltaX * unit, 0);
            if (event.deltaY)
                this.setZoom(event.deltaY < 0, { x: event.clientX, y: event.clientY });
        });
        this.listen(canvas, "keydown", (event) => {
            if (event.key === "Escape") this.onExit();
            else if (event.code === "Space") {
                if (!event.repeat)
                    this.setZoom(this.camera?.distance === VIEW_DISTANCE, this.pointer);
            } else if (event.code === "KeyP") {
                if (!event.repeat) this.togglePause();
            } else if (event.key === "Home") this.resetView();
            else if (event.key === "PageDown") this.changeLevel(this.index + 1);
            else if (event.key === "PageUp") this.changeLevel(this.index - 1);
            else if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
                this.keys.add(event.key);
                this.invalidate();
            } else return;
            event.preventDefault();
        });
        this.listen(canvas, "keyup", (event) => this.keys.delete(event.key));
        this.listen(canvas, "blur", () => this.keys.clear());
    }
    invalidate() {
        if (this.frame || !this.renderer) return;
        this.frame = requestAnimationFrame((time) => {
            this.frame = null;
            const dt = Math.min(0.25, (time - (this.lastFrame ?? time)) / 1000);
            this.lastFrame = time;
            this.updateSimulation(dt);
            if (this.keys.size) {
                const step = dt * 50;
                const held = (key) => Number(this.keys.has(key));

                this.move(
                    (held("ArrowRight") - held("ArrowLeft")) * step,
                    (held("ArrowUp") - held("ArrowDown")) * step,
                );
            } else if (!this.frame) this.lastFrame = null;
            this.renderer?.draw(this.camera, this.simulation);
        });
    }
    destroy() {
        this.lifecycle.abort();
        this.pending?.abort();
        this.toolbar?.remove();
        this.hud?.remove();
        cancelAnimationFrame(this.frame);
        this.renderer?.destroy();
    }
}
