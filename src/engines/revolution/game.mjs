import { JsonStore } from "../../platform/storage.mjs";
import { readInterface, campaignStates } from "./resources/interface.mjs";
import { RevolutionInterface, Screen, interfacePoint, skillAt } from "./rendering/interface.mjs";
import { RevolutionAudio, levelTrack } from "./audio.mjs";
import { entryView, ENTRY_END, ENTRY_TURN_END } from "./rendering/camera.mjs";
import { Simulation, SKILLS } from "./simulation.mjs";
import { actorFiles, readActors, readImpact, readSceneryAssets } from "./resources/sprites.mjs";
import { readRescues, resetRescues, recordRescue, markEndingPlayed } from "./progress.mjs";
import { followCursor, projectCursor, CursorMode } from "./controls.mjs";
import { readLevel, readLevelMap, COLUMNS } from "./resources/level.mjs";
import {
    RevolutionRenderer,
    renderSize,
    VIEW_DISTANCE,
    perspective,
} from "./rendering/renderer.mjs";
import { OpeningCredits, CREDITS_DURATION } from "./rendering/credits.mjs";
import {
    fetchResource,
    loadBundle,
    loadCredits,
    loadEnhancedInterface,
    loadMapBackground,
} from "./resources/assets.mjs";

// The Windows camera uses a 640 x 480 reference viewport (0045c67c).
const VIEWPORT_HEIGHT = 480;
const ZOOM_MARGIN_Y = 130;
const ZOOM_RANGE_X = 320 - 230;
const ZOOM_DURATION_MS = 300;
const TOUCH_PINCH_THRESHOLD = 12; // CSS pixels between zoom changes.
const TRACKPAD_PINCH_THRESHOLD = 0.08; // Fraction of the initial finger separation.
const MAX_FRAME_SECONDS = 0.1; // 0045d7c7, before fast-forward repeats the simulation.
const MIN_HEIGHT = -10.5;
const MAX_HEIGHT = 47.5;
const clamp = (x, low, high) => Math.max(low, Math.min(x, high));

export class RevolutionGame {
    constructor(canvas, { definition, onExit, onError, musicVolume = 0.5, effectsVolume = 1 }) {
        this.canvas = canvas;
        this.definition = definition;
        this.onExit = onExit;
        this.onError = onError;
        this.lifecycle = new AbortController();
        this.keys = new Set();
        this.entryTime = ENTRY_END;
        this.enhancedGraphics = true;
        this.controls = { showNames: true, reversed: false, mode: CursorMode.FREE };
        this.volumes = { music: musicVolume, effects: effectsVolume };
    }
    listen(target, type, callback) {
        target.addEventListener(type, callback, { signal: this.lifecycle.signal });
    }
    async start() {
        const { assetsURL, id } = this.definition;
        const { signal } = this.lifecycle;
        this.preferences = new JsonStore("js-lemmings.settings." + id, {
            legacyKey: "js-lemmings.settings.revolution-2000",
        });
        const settings = this.preferences.read();
        const { graphics } = this.definition;
        this.aspectRatio = ["4:3", "16:9"].includes(settings?.aspectRatio)
            ? settings.aspectRatio
            : graphics.aspectRatio;
        const { width, height } = renderSize({ ...graphics, aspectRatio: this.aspectRatio });
        this.canvas.width = width;
        this.canvas.height = height;
        this.enhancedGraphics = settings?.enhancedGraphics !== false;
        if (settings?.controls) {
            const { showNames, reversed, mode } = settings.controls;
            this.controls = {
                showNames: showNames !== false,
                reversed: reversed === true,
                mode: Object.values(CursorMode).includes(mode) ? mode : CursorMode.FREE,
            };
        }
        const valid = (v) => Number.isFinite(v) && v >= 0 && v <= 1;
        if (valid(settings?.music) && valid(settings.effects))
            this.volumes = { music: settings.music, effects: settings.effects };
        this.audio = new RevolutionAudio(assetsURL, signal, this.volumes);
        const [map, art, languages, enhancements, credits] = await Promise.all([
            fetchResource(new URL("levelmap.dat", assetsURL), signal).then((response) =>
                response.arrayBuffer(),
            ),
            loadBundle(new URL("interface.gz", assetsURL), signal),
            Promise.all(
                this.definition.locales.map(async ({ url }) => {
                    const response = await fetchResource(url, signal);
                    return response.json();
                }),
            ),
            this.enhancedGraphics ? loadEnhancedInterface(signal, this.aspectRatio) : null,
            this.enhancedGraphics ? loadCredits(this.definition.creditsURL, signal) : null,
        ]);
        if (signal.aborted) {
            enhancements?.close();
            credits?.close();
            return;
        }
        this.levels = readLevelMap(new Uint8Array(map));
        const data = readInterface(art, this.levels);
        this.gl = this.canvas.getContext("webgl2", { alpha: false, antialias: true });
        if (!this.gl) throw new Error("Lemmings Revolution requires WebGL 2");
        this.ui = new RevolutionInterface(this.gl, data, enhancements);
        // Keep the video decoder off the page. Its frames use the same canvas as the game.
        this.video = document.createElement("video");
        this.video.playsInline = true;
        this.languages = languages;
        this.selectInitialLanguage(settings?.language);
        this.actorBanks = new Map();
        this.index = 0;
        this.installInput();
        this.listen(this.video, "ended", () => this.endMovie());
        this.listen(this.video, "error", () => this.endMovie());
        // WinMain plays the silent credits before FRONTEND.AVI, then opens screen 7.
        const intro = () => this.movie("frontend", () => this.show(Screen.MAIN));
        if (credits) this.playCredits(credits, intro);
        else this.movie("credits", intro);
    }
    async resumeRenderedCredits() {
        if (this.loadingCredits) return;
        this.loadingCredits = true;
        const { signal } = this.lifecycle;
        try {
            const assets = await loadCredits(this.definition.creditsURL, signal);
            if (!assets) return;
            if (signal.aborted || !this.enhancedGraphics || this.movieName !== "credits") {
                assets.close();
                return;
            }
            const elapsed = this.video.currentTime;
            this.stopMovie();
            this.playCredits(assets, this.afterMovie, elapsed);
        } catch (error) {
            if (!signal.aborted) this.onError(error);
        } finally {
            this.loadingCredits = false;
        }
    }
    playCredits(assets, after, offset = 0) {
        this.show(Screen.MOVIE);
        this.afterMovie = after;
        this.creditsElapsed = offset;
        this.credits = new OpeningCredits(this.gl, assets);
        let start;
        const drawFrame = (now) => {
            start ??= now;
            const elapsed = offset + (now - start) / 1000;
            this.creditsElapsed = elapsed;
            if (elapsed >= CREDITS_DURATION) return this.endMovie();
            if (!this.gl.isContextLost()) this.credits.draw(elapsed);
            this.movieFrame = requestAnimationFrame(drawFrame);
        };
        this.movieFrame = requestAnimationFrame(drawFrame);
    }
    movie(name, after, offset = 0) {
        this.movieName = name;
        this.audio.track(null);
        this.show(Screen.MOVIE);
        const video = this.video;
        this.afterMovie = after;
        video.src = new URL(name + ".mp4", this.definition.assetsURL);
        if (offset) video.currentTime = offset;
        video.volume = this.volumes.music;
        video.muted = false;
        const drawFrame = () => {
            if (this.afterMovie !== after) return;
            if (video.readyState >= video.HAVE_CURRENT_DATA && !this.gl.isContextLost()) {
                this.ui.drawVideo(video);
            }
            this.movieFrame = video.requestVideoFrameCallback
                ? video.requestVideoFrameCallback(drawFrame)
                : requestAnimationFrame(drawFrame);
        };
        drawFrame();
        video.play().catch((error) => {
            if (error.name === "AbortError" || this.afterMovie !== after) return;
            if (error.name === "NotAllowedError") {
                video.muted = true;
                video.play().catch(() => {
                    if (this.afterMovie === after) this.endMovie();
                });
            } else this.endMovie();
        });
    }
    endMovie() {
        if (!this.afterMovie) return;
        const next = this.afterMovie;
        this.afterMovie = null;
        this.stopMovie();
        next();
    }
    stopMovie() {
        this.movieName = null;
        if (this.credits) {
            cancelAnimationFrame(this.movieFrame);
            this.credits.destroy();
            this.credits = null;
            return;
        }
        const video = this.video;
        if (video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(this.movieFrame);
        else cancelAnimationFrame(this.movieFrame);
        video.pause();
        video.removeAttribute("src");
        video.load();
    }
    show(screen) {
        this.screen = screen;
        this.keys.clear();
        this.drag = null;
        this.trackpadPinch = null;
        this.fastPointer = null;
        this.rightPointer = null;
        this.lastFrame = null;
        this.highlight = -1;
        this.hoverSlot = -1;
        this.focus = 0;
        this.cursorKey = null;
        this.device = null;
        this.ratePointer = null;
        this.keyFast = false;
        this.aim = null;
        this.canvas.style.cursor = screen === Screen.PLAY ? "none" : "default";
        if (screen === Screen.PLAY) {
            this.invalidate();
            return;
        }
        cancelAnimationFrame(this.frame);
        this.frame = null;
        if ([Screen.LOADING, Screen.MOVIE, Screen.MAP, Screen.MAIN].includes(screen))
            this.audio.setStage(null, null);
        if (screen === Screen.MAP || screen === Screen.MAIN) {
            this.pending?.abort();
            this.renderer?.destroy();
            this.renderer = null;
            this.simulation = null;
            this.world = null;
            this.camera = null;
            this.states = campaignStates(this.ui.art.nodes, readRescues(this.definition.id));
            if (screen === Screen.MAIN) this.mainMenu = this.mainMenuItems();
            this.audio.track(1);
        }
        if (screen === Screen.SUCCESS || screen === Screen.FAILURE) this.audio.track(1);
        this.ui.drawMenu(this);
    }
    selectInitialLanguage(saved, browser = globalThis.navigator) {
        const { locales } = this.definition;
        this.languageChosen = Number.isInteger(saved) && saved >= 0 && saved < locales.length;
        if (this.languageChosen) {
            this.language = saved;
            return;
        }
        const preferred = browser?.languages?.length ? browser.languages : [browser?.language];
        const codes = locales.map(({ code }) => code.toLowerCase());
        for (const tag of preferred) {
            if (!tag) continue;
            // Try each preference from most specific to least specific before the next one.
            const parts = tag.toLowerCase().split("-");
            while (parts.length) {
                const index = codes.indexOf(parts.join("-"));
                if (index >= 0) {
                    this.language = index;
                    return;
                }
                parts.pop();
            }
        }
        this.language = 0;
    }
    get strings() {
        return this.languages[this.language];
    }
    mainMenuItems() {
        const hasProgress = this.states.includes("cleared");
        const items = [
            {
                label: this.strings.newGame,
                activate: () => this.show(hasProgress ? Screen.NEW : Screen.MAP),
            },
            { label: this.strings.languageSelection, activate: () => this.show(Screen.LANGUAGE) },
            { label: this.strings.options, activate: () => this.openAudio() },
            { label: this.strings.quit, activate: () => this.onExit() },
        ];
        if (hasProgress)
            items.unshift({
                label: this.strings.currentGame,
                activate: () => this.show(Screen.MAP),
            });
        return items;
    }
    openAudio() {
        this.audioReturn = this.screen;
        this.originalVolumes = { ...this.volumes };
        this.show(Screen.AUDIO);
    }
    setAspectRatio(aspectRatio) {
        if (aspectRatio === this.aspectRatio) return;
        const { width } = renderSize({ ...this.definition.graphics, aspectRatio });
        this.aspectRatio = aspectRatio;
        this.canvas.width = width;
        this.ui.updateViewport();
        this.savePreferences(this.screen === Screen.AUDIO ? this.originalVolumes : this.volumes);
        this.syncMapBackground();
        this.redrawGraphics();
    }
    async syncMapBackground() {
        const { aspectRatio } = this;
        const assets = this.ui.enhancements;
        if (!this.enhancedGraphics || !assets || assets.mapAspectRatio === aspectRatio) return;
        const { signal } = this.lifecycle;
        try {
            const image = await loadMapBackground(signal, aspectRatio);
            if (!image) return;
            if (signal.aborted || aspectRatio !== this.aspectRatio) return image.close();
            this.ui.replaceMapBackground(image, aspectRatio);
            if (this.screen === Screen.MAP) this.redrawGraphics();
        } catch (error) {
            if (!signal.aborted) this.onError(error);
        }
    }
    setEnhancedGraphics(enabled) {
        this.enhancedGraphics = enabled;
        this.ui.setEnhanced(enabled);
        if (enabled) this.syncMapBackground();
        this.savePreferences(this.screen === Screen.AUDIO ? this.originalVolumes : this.volumes);
        if (this.credits && !enabled) {
            this.stopMovie();
            this.movie("credits", this.afterMovie, this.creditsElapsed);
        } else if (this.movieName === "credits" && enabled) {
            this.resumeRenderedCredits();
        } else this.redrawGraphics();
        if (!enabled || this.ui.enhancements || this.loadingGraphics) return;
        // An original-mode launch skips enhanced assets until the player opts in.
        const { signal } = this.lifecycle;
        this.loadingGraphics = loadEnhancedInterface(signal, this.aspectRatio)
            .then((assets) => {
                if (signal.aborted) return assets.close();
                this.ui.installEnhancements(assets);
                this.syncMapBackground();
                if (this.enhancedGraphics) this.redrawGraphics();
            })
            .catch((error) => {
                if (!signal.aborted) this.onError(error);
            })
            .finally(() => {
                this.loadingGraphics = null;
            });
    }
    redrawGraphics() {
        if (this.gl.isContextLost()) return;
        if (this.screen === Screen.PLAY) this.invalidate();
        else if (this.screen !== Screen.MOVIE) this.ui.drawMenu(this);
    }
    savePreferences(volumes = this.volumes) {
        this.preferences.save({
            ...volumes,
            enhancedGraphics: this.enhancedGraphics,
            aspectRatio: this.aspectRatio,
            language: this.languageChosen ? this.language : undefined,
            controls: this.controls,
        });
    }
    volume(index, value) {
        const key = index === 0 ? "music" : "effects";
        this.volumes[key] = clamp(value, 0, 1);
        this.audio.setVolumes(this.volumes);
        if (index === 1) this.audio.effect("changeop");
        this.ui.drawMenu(this);
    }
    back() {
        if (![Screen.PLAY, Screen.MOVIE, Screen.LOADING].includes(this.screen))
            this.audio.effect("ting");
        switch (this.screen) {
            case Screen.MOVIE:
                this.endMovie();
                break;
            case Screen.MAIN:
                this.onExit();
                break;
            case Screen.PLAY:
                if (this.paused) this.togglePause();
                else this.show(Screen.PAUSE);
                break;
            case Screen.CONTROLS:
                this.show(Screen.PAUSE);
                break;
            case Screen.PAUSE:
                this.show(Screen.PLAY);
                break;
            case Screen.AUDIO:
                this.volumes = this.originalVolumes;
                this.audio.setVolumes(this.volumes);
                this.show(this.audioReturn);
                break;
            case Screen.LOADING:
            case Screen.FAILURE:
                this.show(Screen.MAP);
                break;
            case Screen.SUCCESS:
                this.continueCampaign();
                break;
            default:
                this.show(Screen.MAIN);
        }
    }
    activate(i, x) {
        if (i < 0) return;
        if (this.screen === Screen.AUDIO && i < 2) {
            const center = this.ui.width / 2;
            const volume = i ? this.volumes.effects : this.volumes.music;
            const value =
                x == null
                    ? volume + 1 / 16
                    : Math.abs(x - center) > 88
                      ? volume + Math.sign(x - center) / 16
                      : (x - center + 88) / 176;
            this.volume(i, value);
            return;
        }
        this.audio.effect("ting");
        switch (this.screen) {
            case Screen.CONTROLS: {
                const controls = this.pendingControls;
                if (i === 0) controls.showNames = !controls.showNames;
                if (i === 1) controls.reversed = !controls.reversed;
                if (i === 2) controls.mode = (controls.mode + (x === this.ui.width ? 1 : 2)) % 3;
                if (i === 3) {
                    this.controls = controls;
                    this.savePreferences();
                    this.show(Screen.PAUSE);
                } else this.ui.drawMenu(this);
                break;
            }
            case Screen.MAIN:
                this.mainMenu[i].activate();
                break;
            case Screen.NEW:
                if (i === 0) resetRescues(this.definition.id);
                this.show(i === 0 ? Screen.MAP : Screen.MAIN);
                break;
            case Screen.LANGUAGE:
                this.language = i;
                this.languageChosen = true;
                this.savePreferences();
                this.show(Screen.MAIN);
                break;
            case Screen.AUDIO:
                this.savePreferences();
                this.show(this.audioReturn);
                break;
            case Screen.MAP:
                this.show(Screen.MAIN);
                break;
            case Screen.PAUSE:
                if (i === 0) this.show(Screen.PLAY);
                if (i === 1) this.restart();
                if (i === 2) this.show(Screen.MAP);
                if (i === 3) this.openAudio();
                if (i === 4) {
                    this.pendingControls = { ...this.controls };
                    this.show(Screen.CONTROLS);
                }
                break;
            case Screen.FAILURE:
                if (i === 0) this.restart();
                else this.show(Screen.MAP);
                break;
            case Screen.SUCCESS:
                this.continueCampaign();
                break;
        }
    }
    continueCampaign() {
        const best = readRescues(this.definition.id);
        const complete = this.ui.art.nodes.every((n) => !n.required || best[n.index]);
        if (complete && markEndingPlayed(this.definition.id)) {
            this.movie("congrats", () => this.show(Screen.MAP));
        } else this.show(Screen.MAP);
    }
    menuPointer(x, y, click) {
        if (this.screen === Screen.MOVIE) {
            if (click) this.endMovie();
            return;
        }
        const button = this.ui.buttonAt(x, y);
        const index = this.screen === Screen.MAP ? this.ui.mapNodeAt(x, y) : -1;
        const node = index >= 0 && this.states[index] !== "locked" ? index : -1;
        this.canvas.style.cursor = button >= 0 || node >= 0 ? "pointer" : "default";
        if (click) {
            if (node >= 0) {
                this.audio.effect("ting");
                this.changeLevel(this.ui.art.nodes[node].index);
            } else this.activate(button, x);
        } else if (this.focus !== button || this.highlight !== node) {
            this.focus = button;
            this.highlight = node;
            this.ui.drawMenu(this);
        }
    }
    menuKey(key) {
        if (this.screen === Screen.MOVIE) {
            if (key === "Enter" || key === " ") this.endMovie();
            return;
        }
        const count = this.ui.buttons.length;
        if (!count) return;
        if (this.screen === Screen.MAP) {
            const open = this.states.flatMap((s, i) => (s === "locked" ? [] : [i]));
            if (key === "Enter" && this.highlight >= 0) {
                this.audio.effect("ting");
                this.changeLevel(this.ui.art.nodes[this.highlight].index);
                return;
            }
            if (key.startsWith("Arrow")) {
                this.audio.effect("ting");
                const dir = ["ArrowUp", "ArrowLeft"].includes(key) ? -1 : 1;
                this.highlight =
                    open[(open.indexOf(this.highlight) + dir + open.length) % open.length];
                this.focus = -1;
            }
        } else if (key === "ArrowDown" || key === "ArrowUp") {
            this.audio.effect("ting");
            this.focus = (this.focus + (key === "ArrowDown" ? 1 : -1) + count) % count;
        } else if (
            this.focus >= 0 &&
            ((this.screen === Screen.AUDIO && this.focus < 2) ||
                (this.screen === Screen.CONTROLS && this.focus < 3)) &&
            ["ArrowRight", "ArrowLeft"].includes(key)
        ) {
            this.activate(this.focus, key === "ArrowLeft" ? 0 : this.ui.width);
        }
        if (key === "Enter" || key === " ") this.activate(this.focus);
        else this.ui.drawMenu(this);
    }
    togglePause() {
        if (!this.simulation || this.simulation.finished) return;
        this.paused = !this.paused;
        if (this.entryTime >= ENTRY_END) this.audio.pauseMusic(this.paused);
        this.lastFrame = null;
        this.invalidate();
    }
    restart() {
        this.simulation = new Simulation(this.levels[this.index], this.world, this.actors);
        this.simulation.sound = (name, emitter) => this.audio.effect(name, emitter);
        this.paused = false;
        this.skillTime = 0;
        this.skillLabelTime = -Infinity;
        this.nukeClick = null;
        this.entryTime = 0;
        this.audio.track(levelTrack(), true);
        this.resetView();
        this.audio.setStage(this.world.vertices, this.view);
        this.show(Screen.PLAY);
    }
    get view() {
        return entryView(this.zoom?.view ?? this.camera, this.entryTime);
    }
    get fastForward() {
        return this.keyFast || this.fastPointer != null || this.rightPointer != null;
    }
    updateSimulation(dt) {
        const sim = this.simulation;
        if (this.paused) return;
        // The view advances once per frame even when gameplay runs seven times.
        if (this.entryTime < ENTRY_END) {
            const before = this.entryTime;
            this.entryTime += dt;
            // Each entrance calls Letsgo when the camera finishes its turn (00425a75).
            if (before < ENTRY_TURN_END && this.entryTime >= ENTRY_TURN_END) {
                sim.hatches.forEach(() => this.audio.effect("letsgo"));
            }
            if (this.entryTime >= ENTRY_END) this.audio.pauseMusic(false);
        }
        const saved = sim.saved;
        // The patched game runs seven updates per frame while slot 8 is held (004b15f8).
        const cycles = this.fastForward ? 7 : 1;
        for (let i = 0; i < cycles && !sim.resultsReady; i++) sim.advance(dt);
        const rescued = sim.result?.saved ?? sim.saved;
        if (rescued > saved && rescued >= sim.level.required) {
            recordRescue(this.definition.id, this.index, rescued);
        }
        if (sim.resultsReady) {
            const { success } = sim.result;
            this.movie(success ? "complete" : "failed", () =>
                this.show(success ? Screen.SUCCESS : Screen.FAILURE),
            );
            return;
        }
        this.invalidate();
    }
    changeLevel(index) {
        this.openLevel((index + this.levels.length) % this.levels.length).catch(this.onError);
    }
    async openLevel(index) {
        this.pending?.abort();
        this.pending = new AbortController();
        const { signal } = this.pending;
        const { id } = this.levels[index];
        this.index = index;
        this.show(Screen.LOADING);
        this.audio.track(null);
        for (const name of [
            "letsgo",
            "action",
            "changeop",
            "fallsplat",
            "yippee",
            "explode",
            "ohno",
            "chink",
        ])
            this.audio.preload(name);
        this.simulation = null;
        this.world = null;
        this.renderer?.destroy();
        this.renderer = null;
        try {
            const url = new URL(id + ".gz", this.definition.assetsURL);
            const [bytes, impact, scenery] = await Promise.all([
                loadBundle(url, signal),
                this.impact
                    ? null
                    : loadBundle(new URL("impact.gz", this.definition.assetsURL), signal),
                this.scenery
                    ? null
                    : loadBundle(new URL("scenery.gz", this.definition.assetsURL), signal),
            ]);
            if (signal.aborted) return;
            if (impact) this.impact = readImpact(impact);
            if (scenery) this.scenery = readSceneryAssets(scenery);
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
            if (!this.gl.isContextLost()) this.createRenderer();
            this.restart();
        } catch (error) {
            if (!signal.aborted) throw error;
        }
    }
    createRenderer() {
        this.renderer = new RevolutionRenderer(
            this.gl,
            this.world,
            this.actors,
            this.impact,
            this.scenery,
        );
        const species = Math.min(...this.actors.keys());
        this.ui.setActors(this.actors.get(species), this.renderer.sheets.get(species));
    }
    resetView() {
        this.turn = null;
        this.zoom = null;
        this.aim = null;
        this.camera ??= {};
        Object.assign(this.camera, {
            column: this.world?.gameplay.initialColumn ?? this.simulation?.hatches[0].x ?? 80,
            height: 0,
            distance: VIEW_DISTANCE,
        });
        this.invalidate();
    }
    setZoom(zoomed, pointer) {
        if (!this.camera) return;
        const distance = zoomed ? VIEW_DISTANCE / 2 : VIEW_DISTANCE;
        if (this.camera.distance === distance) return;
        // Input uses the target camera. Reversing starts from the last frame on screen.
        const from = { ...(this.zoom?.view ?? this.camera) };
        this.camera.distance = distance;
        this.frameZoom(zoomed, pointer);
        // Keep manual rotation responsive and take the short path across column zero.
        const delta = this.camera.column - from.column;
        const rotation = delta - Math.round(delta / COLUMNS) * COLUMNS;
        this.zoom = { start: performance.now(), from, rotation, view: from };
        this.invalidate();
    }
    advanceZoom(time) {
        const { start, from, rotation } = this.zoom;
        const t = clamp((time - start) / ZOOM_DURATION_MS, 0, 1);
        const remaining = 1 - t * t * (3 - 2 * t);
        const turn = rotation * remaining;
        const target = this.camera;
        if (t === 1) this.zoom = null;
        else {
            this.zoom.view = {
                column: (target.column - turn + COLUMNS) % COLUMNS,
                height: target.height + (from.height - target.height) * remaining,
                distance: target.distance + (from.distance - target.distance) * remaining,
            };
            this.invalidate();
        }
        if (this.aim)
            this.aim = projectCursor(
                this.view,
                this.canvas.getBoundingClientRect(),
                this.aim,
                turn,
            );
    }
    // 00452eb7 frames the cursor once on entry. Express both axes in original
    // pixels so widescreen adds space at the sides without stretching the view.
    frameZoom(zoomed, pointer) {
        if (this.aim) {
            this.aim = followCursor(
                this.camera,
                this.controls.mode,
                this.canvas.getBoundingClientRect(),
                this.aim,
                0,
                0,
            );
            return;
        }
        this.camera.height = 0;
        if (!zoomed) return;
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
    beginPinch(event) {
        const first = this.drag;
        if (!first?.touch || first.pinch) return;
        this.canvas.setPointerCapture(event.pointerId);
        first.actor = null;
        first.pinch = {
            id: event.pointerId,
            x: event.clientX,
            y: event.clientY,
            span: Math.hypot(first.x - event.clientX, first.y - event.clientY),
            focus: { x: (first.x + event.clientX) / 2, y: (first.y + event.clientY) / 2 },
        };
    }
    movePinch(event) {
        const first = this.drag,
            second = first.pinch;
        const point = event.pointerId === first.id ? first : second;
        if (point.id !== event.pointerId) return;
        point.x = event.clientX;
        point.y = event.clientY;
        const span = Math.hypot(first.x - second.x, first.y - second.y);
        this.updatePinch(second, span, TOUCH_PINCH_THRESHOLD);
    }
    updatePinch(pinch, span, threshold) {
        // Track the last extreme so reversing the pinch works without lifting either finger.
        const zoomIn = this.camera.distance === VIEW_DISTANCE;
        pinch.span = zoomIn ? Math.min(pinch.span, span) : Math.max(pinch.span, span);
        if (Math.abs(span - pinch.span) < threshold) return;
        pinch.span = span;
        this.setZoom(zoomIn, pinch.focus);
    }
    move(dx, dy) {
        if (!this.camera) return;
        const c = this.camera;
        c.column = (((c.column + dx) % COLUMNS) + COLUMNS) % COLUMNS;
        // 0045caa3 applies the bounded vertical offset only in the close-up view.
        if (c.distance < VIEW_DISTANCE) c.height = clamp(c.height + dy, MIN_HEIGHT, MAX_HEIGHT);
        this.invalidate();
    }
    choose(slot) {
        const sim = this.simulation;
        if (slot === 9) {
            const now = performance.now();
            if (this.nukeClick != null && now - this.nukeClick <= 500) sim.nuke();
            this.nukeClick = now;
        } else {
            this.nukeClick = null;
            if (sim.skills.get(SKILLS[slot]) && sim.selectSkill(SKILLS[slot])) {
                this.skillTime = sim.elapsed;
                this.skillLabelTime = sim.elapsed;
                this.audio.effect("changeop");
            }
        }
        this.invalidate();
    }
    cycleSkill(step) {
        const sim = this.simulation;
        let slot = SKILLS.indexOf(sim.skill);
        for (let i = 0; i < SKILLS.length; i++) {
            slot = (slot + step + SKILLS.length) % SKILLS.length;
            if (sim.skills.get(SKILLS[slot])) return this.choose(slot);
        }
    }
    // 00453149 queues an extra half turn on top of the unfinished rotation.
    halfTurn() {
        const { columns = 0, progress = 0, duration = 0, elapsed = 0 } = this.turn ?? {};
        this.turn = {
            columns: columns * (1 - progress) + COLUMNS / 2,
            duration: Math.min(3, duration - elapsed + 0.384),
            elapsed: 0,
            progress: 0,
        };
        this.invalidate();
    }
    advanceTurn(dt) {
        const turn = this.turn;
        turn.elapsed = Math.min(turn.duration, turn.elapsed + dt);
        const progress = 1 - (1 - turn.elapsed / turn.duration) ** 4;
        this.move((progress - turn.progress) * turn.columns, 0);
        turn.progress = progress;
        if (turn.elapsed === turn.duration) this.turn = null;
    }
    get direction() {
        return Number(this.keys.has("ArrowRight")) - Number(this.keys.has("ArrowLeft"));
    }
    pickActor() {
        if (
            this.device?.hatch ||
            !this.pointer ||
            (this.keys.has("ArrowLeft") && this.keys.has("ArrowRight"))
        )
            return null;
        const { x, y } = this.aim ?? this.pointer;
        return this.renderer?.pick(x, y, this.simulation, this.direction);
    }
    assign(actor = this.pickActor()) {
        if (!this.simulation?.assign(actor)) return false;
        if (this.paused) this.togglePause();
        this.invalidate();
        return true;
    }
    updateCursor() {
        this.device = null;
        if (this.screen !== Screen.PLAY || !this.pointer) return;
        let key;
        if (this.drag) key = "^CURGRAB";
        else if (this.hoverSlot >= 0) key = "_CURMSEDWN";
        else {
            this.device = this.renderer?.pickDevice(
                this.aim ?? this.pointer,
                this.simulation,
                this.view,
            );
            const base = this.pickActor() ? "_CURLEM" : "_CURNOLEM";
            const suffix = this.direction < 0 ? "LEFT" : this.direction > 0 ? "RIGHT" : "";
            const requested = this.device?.cursor ?? base + suffix;
            key = this.ui.images.has(requested) ? requested : base;
        }
        this.cursorKey = key;
    }
    installInput() {
        const canvas = this.canvas;
        this.listen(canvas, "webglcontextlost", (event) => {
            event.preventDefault();
            cancelAnimationFrame(this.frame);
            this.frame = null;
            this.lastFrame = null;
            this.renderer = null;
        });
        this.listen(canvas, "webglcontextrestored", () => {
            try {
                this.ui.restore();
                this.credits?.restore();
                if (this.world) this.createRenderer();
                this.redrawGraphics();
            } catch (error) {
                this.onError(error);
            }
        });
        this.listen(canvas, "contextmenu", (event) => event.preventDefault());
        this.listen(canvas, "pointerleave", () => {
            this.pointer = null;
            this.aim = null;
            this.hoverSlot = -1;
            this.invalidate();
        });
        const holdRight = (pointerId) => {
            canvas.setPointerCapture(pointerId);
            this.rightPointer = pointerId;
            this.invalidate();
        };
        this.listen(canvas, "pointerdown", (event) => {
            const touch = event.pointerType === "touch";
            if (!event.isPrimary) {
                if (touch && this.screen === Screen.PLAY) this.beginPinch(event);
                return;
            }
            if (event.button > 2) return;
            this.pointer = { x: event.clientX, y: event.clientY, pointerType: event.pointerType };
            if (event.pointerType !== "mouse") this.aim = null;
            canvas.focus();
            this.audio.unlock();
            const { x, y } = interfacePoint(canvas, this.ui.width, event.clientX, event.clientY);
            if (this.screen !== Screen.PLAY) {
                if (event.button === 0) this.menuPointer(x, y, true);
                return;
            }
            if (event.button === 2) return holdRight(event.pointerId);
            const slot = skillAt(x, y);
            if (event.button === 0 && slot !== -1) {
                if (slot === 8) {
                    canvas.setPointerCapture(event.pointerId);
                    this.fastPointer = event.pointerId;
                }
                this.choose(slot);
                return;
            }
            let actor = null;
            if (event.button === 0) {
                this.hoverSlot = slot;
                this.updateCursor();
                if (this.device?.hatch) {
                    // Right-click is reserved for fast-forward in the web port.
                    canvas.setPointerCapture(event.pointerId);
                    const step = event.shiftKey ? 1 : -1;
                    this.simulation.changeRate(this.device.hatch, step);
                    this.ratePointer = { id: event.pointerId, step, last: performance.now() };
                    this.invalidate();
                    return;
                }
                // A second finger can turn a tap on a lemming into a pinch.
                if (touch) actor = this.pickActor();
                else if (this.assign()) return;
            }
            canvas.setPointerCapture(event.pointerId);
            this.aim = null;
            this.drag = {
                touch,
                actor,
                id: event.pointerId,
                buttons: event.buttons,
                x: event.clientX,
                y: event.clientY,
            };
            this.updateCursor();
        });
        const release = ({ pointerId, type }, held = 0) => {
            if (this.ratePointer?.id === pointerId && !(held & 1)) this.ratePointer = null;
            if (this.fastPointer === pointerId && !(held & 1)) this.fastPointer = null;
            if (this.rightPointer === pointerId && !(held & 2)) this.rightPointer = null;
            const drag = this.drag;
            if (
                drag?.pinch?.id === pointerId ||
                (drag?.id === pointerId && !(held & drag.buttons))
            ) {
                this.drag = null;
                if (type === "pointerup" && drag.actor) this.assign(drag.actor);
            }
            this.invalidate();
            this.updateCursor();
        };
        for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
            this.listen(canvas, type, release);
        }
        this.listen(canvas, "pointermove", (event) => {
            if (this.drag?.pinch) return this.movePinch(event);
            if (!event.isPrimary) return;
            this.pointer = { x: event.clientX, y: event.clientY, pointerType: event.pointerType };
            const { x, y } = interfacePoint(canvas, this.ui.width, event.clientX, event.clientY);
            if (this.screen !== Screen.PLAY) {
                this.menuPointer(x, y, false);
                return;
            }
            // With another button held, a press or release arrives as pointermove.
            if (event.button === 2 && event.buttons & 2) holdRight(event.pointerId);
            else if (event.button >= 0) release(event, event.buttons);
            if (this.drag?.actor || this.entryTime < ENTRY_TURN_END) {
                if (this.drag?.id === event.pointerId) {
                    this.drag.x = event.clientX;
                    this.drag.y = event.clientY;
                }
                return;
            }
            const slot = skillAt(x, y);
            if (slot !== this.hoverSlot) {
                this.hoverSlot = slot;
                this.invalidate();
            }
            if (this.drag?.id !== event.pointerId || !this.camera) {
                // In the browser the HUD and touch input always use absolute coordinates.
                if (
                    this.camera &&
                    this.controls.mode !== CursorMode.FREE &&
                    event.pointerType === "mouse" &&
                    slot < 0
                ) {
                    this.aim = followCursor(
                        this.camera,
                        this.controls.mode,
                        canvas.getBoundingClientRect(),
                        this.aim,
                        event.movementX,
                        event.movementY,
                    );
                } else this.aim = null;
                this.invalidate();
                return;
            }
            const scale =
                ((this.controls.reversed ? -2 : 2) * (this.view.distance - 55)) /
                perspective(1, 1)[1] /
                canvas.clientHeight;
            this.move(
                (this.drag.x - event.clientX) * scale * 0.75,
                (event.clientY - this.drag.y) * scale,
            );
            this.drag.x = event.clientX;
            this.drag.y = event.clientY;
        });
        // Safari exposes trackpad magnification as a scale relative to gesturestart.
        // On touchscreens the two captured pointers already supply the distance.
        this.listen(canvas, "gesturestart", (event) => {
            if (this.screen !== Screen.PLAY) return;
            event.preventDefault();
            if (this.drag?.touch) return;
            const focus =
                Number.isFinite(event.clientX) && Number.isFinite(event.clientY)
                    ? { x: event.clientX, y: event.clientY }
                    : this.pointer;
            this.trackpadPinch = { span: 1, focus };
        });
        this.listen(canvas, "gesturechange", (event) => {
            if (this.screen !== Screen.PLAY) return;
            event.preventDefault();
            if (this.trackpadPinch && !this.drag?.touch && event.scale > 0)
                this.updatePinch(this.trackpadPinch, event.scale, TRACKPAD_PINCH_THRESHOLD);
        });
        this.listen(canvas, "gestureend", (event) => {
            if (this.screen === Screen.PLAY) event.preventDefault();
            this.trackpadPinch = null;
        });
        this.listen(canvas, "wheel", (event) => {
            event.preventDefault();
            if (this.screen !== Screen.PLAY) return;
            if (event.ctrlKey && (this.trackpadPinch || this.drag?.touch)) return;
            const unit = event.deltaMode === 0 ? 0.08 : 3;
            // Trackpad pinches can arrive as Ctrl + wheel with a small horizontal drift.
            if (!event.ctrlKey && event.deltaX && this.entryTime >= ENTRY_TURN_END)
                this.move(event.deltaX * unit, 0);
            if (event.deltaY)
                this.setZoom(event.deltaY < 0, { x: event.clientX, y: event.clientY });
        });
        this.listen(canvas, "keydown", (event) => {
            this.audio.unlock();
            if (event.key === "Escape") {
                if (!event.repeat) this.back();
            } else if (this.screen !== Screen.PLAY) {
                if (!event.repeat || event.key.startsWith("Arrow")) this.menuKey(event.key);
            } else if (["Space", "ControlLeft", "ControlRight"].includes(event.code)) {
                if (!event.repeat)
                    this.setZoom(this.camera?.distance === VIEW_DISTANCE, this.pointer);
            } else if (event.code === "KeyP") {
                if (!event.repeat) {
                    // The patched game explicitly rejects pause in LEMTRIS.
                    if (this.simulation.level.id === "e10_kf_1") this.audio.effect("witch");
                    else this.togglePause();
                }
            } else if (event.code === "KeyO" && this.paused) {
                this.show(Screen.PAUSE);
            } else if (event.code === "Backspace") {
                if (!event.repeat) this.halfTurn();
            } else if (["KeyA", "ArrowUp", "KeyZ", "ArrowDown"].includes(event.code)) {
                if (!event.repeat)
                    this.cycleSkill(["KeyA", "ArrowUp"].includes(event.code) ? -1 : 1);
            } else if (event.code === "Enter") {
                if (!event.repeat) {
                    if (this.hoverSlot === 8) this.keyFast = true;
                    if (this.hoverSlot >= 0) this.choose(this.hoverSlot);
                    else this.assign();
                }
            } else if (event.key === "Home") this.resetView();
            else if (globalThis.__DEV__ === true && ["PageDown", "PageUp"].includes(event.key)) {
                this.changeLevel(this.index + (event.key === "PageDown" ? 1 : -1));
            } else if (
                ["ArrowLeft", "ArrowRight", "Numpad4", "Numpad6", "ShiftLeft"].includes(event.code)
            ) {
                this.keys.add(event.code);
                this.invalidate();
            } else return;
            event.preventDefault();
        });
        this.listen(canvas, "keyup", (event) => {
            if (event.code === "Enter") this.keyFast = false;
            if (this.keys.delete(event.code) || event.code === "Enter") this.invalidate();
        });
        this.listen(canvas, "blur", () => {
            this.keys.clear();
            this.aim = null;
            this.keyFast = false;
            this.ratePointer = null;
            this.fastPointer = null;
            this.rightPointer = null;
            this.drag = null;
            this.trackpadPinch = null;
            this.invalidate();
        });
    }
    invalidate() {
        if (this.frame || !this.renderer || this.screen !== Screen.PLAY) return;
        this.frame = requestAnimationFrame((time) => {
            this.frame = null;
            const dt = Math.min(MAX_FRAME_SECONDS, (time - (this.lastFrame ?? time)) / 1000);
            this.lastFrame = time;
            this.updateSimulation(dt);
            if (this.screen !== Screen.PLAY) return;
            if (this.turn) this.advanceTurn(dt);
            const rotate = Number(this.keys.has("Numpad6")) - Number(this.keys.has("Numpad4"));
            if (rotate) this.move(rotate * dt * 50 * (this.keys.has("ShiftLeft") ? 3 : 1), 0);
            if (this.zoom) this.advanceZoom(time);
            const view = this.view;
            this.audio.updatePositions(view);
            this.renderer?.draw(view, this.simulation);
            this.updateCursor();
            if (this.ratePointer && !this.device?.hatch) this.ratePointer = null;
            if (this.ratePointer) {
                // Keep a held adjustment independent of display refresh rate.
                const ticks = Math.floor(((time - this.ratePointer.last) * 60) / 1000);
                if (ticks > 0) {
                    this.simulation.changeRate(this.device.hatch, ticks * this.ratePointer.step);
                    this.ratePointer.last += (ticks * 1000) / 60;
                }
                this.invalidate();
            }
            if (!this.frame) this.lastFrame = null;
            this.ui.drawGameplay(this);
        });
    }
    destroy() {
        this.lifecycle.abort();
        this.pending?.abort();
        this.afterMovie = null;
        if (this.credits || this.video?.hasAttribute("src")) this.stopMovie();
        this.ui?.destroy();
        this.audio?.destroy();
        this.canvas.style.cursor = "";
        cancelAnimationFrame(this.frame);
        this.renderer?.destroy();
    }
}
