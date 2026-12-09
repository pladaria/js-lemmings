import { readArchive } from "./assets/archive.mjs";
import { loadLevel } from "./assets/levels.mjs";
import { AssetRepository } from "./assets/repository.mjs";
import { AccessCodes } from "./engine/codes.mjs";
import { RULES } from "./engine/rules.mjs";
import { GameSession } from "./engine/session.mjs";
import { PaletteFade } from "../../graphics/palette-fade.mjs";
import { Renderer } from "./graphics/renderer.mjs";
import {
    MINIMAP,
    MINIMAP_CENTER_OFFSET,
    minimapCameraX,
    minimapViewportX,
} from "./graphics/minimap.mjs";
import { AdlibAudio } from "./audio/output.mjs";
import { FixedClock } from "../../platform/clock.mjs";
import { WheelScroll } from "../../platform/wheel-scroll.mjs";
import { MapDrag } from "./input/map-drag.mjs";
import { ProgressStore } from "./progress.mjs";

const FAST_FORWARD_UPDATES_PER_SECOND = 60;
const RELEASE_RATE_REPEAT_DELAY = 400;
const RELEASE_RATE_REPEAT_INTERVAL = 50;

export class ClassicGame {
    constructor(
        canvas,
        {
            definition,
            effect = null,
            onError = null,
            onExit = null,
            edgeScroll = false,
            musicVolume = 0.5,
            effectsVolume = 1.0,
        },
    ) {
        this.definition = definition;
        this.effect = effect;
        this.onError = onError;
        this.onExit = onExit;
        this.disposed = false;
        this.canvas = canvas;
        this.edgeScroll = edgeScroll;
        this.repository = new AssetRepository(definition);
        this.campaign = this.repository.campaign;
        this.codes = new AccessCodes(definition.tables.codeSeed, this.campaign.levelCount);
        this.audio = new AdlibAudio({
            definition: definition.audio,
            musicVolume,
            effectsVolume,
            onError: (error) => {
                console.warn("Audio unavailable:", error);
            },
        });
        this.progress = new ProgressStore({
            gameId: definition.id,
            levelCount: this.campaign.levelCount,
            musicCount: definition.tables.musicOrder.length,
            key: definition.progress?.key,
            legacyKey: definition.progress?.legacyKey,
        });
        this.levelIndex = this.progress.value.level;
        this.rating = this.campaign.ratingIndex(this.levelIndex);
        this.audio.mode = this.progress.value.audio;
        this.screen = "loading";
        this.clock = new FixedClock(RULES.ticksPerSecond);
        this.fade = new PaletteFade();
        this.pendingScreen = null;
        this.outgoingFrame = null;
        this.pointer = { x: -100, y: -100, walkersOnly: false, direction: 0 };
        this.pointerClient = null;
        this.minimapDrag = null;
        this.releaseRateHold = null;
        this.fastForwardPointer = null;
        this.fastForwardStartedAt = 0;
        this.mapDrag = new MapDrag(canvas, {
            enabled: () => this.screen === "game" && !this.fade.active,
            position: (event) => this.pointerPosition(event),
            getView: () => this.game.view,
            setView: (view) => (this.game.view = view),
            releasePointer: (pointerId) => this.releasePointer(pointerId),
        });
        this.wheelScroll = new WheelScroll(canvas, {
            getView: () => ({ x: this.game.view, y: 0 }),
            setView: ({ x }) => (this.game.view = x),
            limits: () => ({
                left: RULES.minimumViewX,
                right: RULES.maximumViewX,
                top: 0,
                bottom: 0,
            }),
        });
        this.held = new Set();
        this.code = "";
        this.inputMode = this.progress.value.inputMode ?? "Mouse";
        this.loadingId = 0;
        this.nukeClick = -Infinity;
        this.listeners = [];
        this.onKey = this.onKey.bind(this);
        this.frame = this.frame.bind(this);
    }
    listen(target, event, callback, options) {
        target.addEventListener(event, callback, options);
        this.listeners.push(() => target.removeEventListener(event, callback, options));
    }
    async start() {
        const [main] = await Promise.all([
            this.repository.read("main.dat"),
            this.audio.load(this.repository),
        ]);
        if (this.disposed) return;
        this.main = readArchive(main);
        this.renderer = new Renderer(this.canvas, this.main, this.definition);
        this.renderer.afterPresent = () => this.effect?.present();
        this.renderer.fade = this.fade;
        this.renderer.menuPointer = () =>
            this.screen === "game" ? null : this.pointerPosition(this.pointerClient);
        this.listen(this.canvas, "pointerenter", (event) => this.movePointer(event));
        this.listen(this.canvas, "pointermove", (event) => {
            this.movePointer(event, this.mapDrag.move(event));
        });
        this.listen(this.canvas, "pointerleave", () => {
            this.pointerClient = null;
            this.updateBrowserCursor();
        });
        this.listen(this.canvas, "pointerdown", (event) => {
            if (this.minimapDrag) return;
            if (this.releaseRateHold && event.pointerId !== this.releaseRateHold.pointerId) return;
            this.audio.unlock();
            event.preventDefault();
            this.canvas.focus();
            this.movePointer(event);
            const firstTouch = event.pointerType === "touch" && !this.mapDrag.active;
            if (this.mapDrag.start(event)) {
                if (firstTouch) this.click(0);
                return;
            }
            if (!this.startMinimapDrag(event)) {
                this.click(event.button);
                this.startReleaseRateHold(event);
            }
        });
        for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
            this.listen(this.canvas, type, (event) => {
                this.mapDrag.end(event);
                if (type !== "pointerup" || !(event.buttons & 2)) this.stopFastForward(event);
                if (type !== "pointerup" || !(event.buttons & 1)) {
                    this.stopReleaseRateHold(event);
                    this.stopMinimapDrag(event);
                }
            });
        this.listen(window, "pointerup", (event) => {
            this.mapDrag.end(event);
            if (!(event.buttons & 2)) this.stopFastForward(event);
            if (!(event.buttons & 1)) this.stopReleaseRateHold(event);
        });
        this.listen(this.canvas, "contextmenu", (event) => event.preventDefault());
        this.listen(this.canvas, "auxclick", (event) => {
            if (event.button === 1) event.preventDefault();
        });
        this.listen(
            this.canvas,
            "wheel",
            (event) => {
                if (
                    this.fade.active ||
                    this.screen !== "game" ||
                    event.ctrlKey ||
                    (!event.deltaX && !event.deltaY)
                )
                    return;
                this.movePointer(event);
                if (!this.isPointerInBounds()) return;
                event.preventDefault();
                this.wheelScroll.scroll(event);
            },
            { passive: false },
        );
        this.listen(window, "keydown", this.onKey);
        this.listen(window, "keyup", (event) => {
            this.held.delete(event.code);
            this.pointer.walkersOnly = event.shiftKey;
            this.pointer.direction = this.held.has("ArrowLeft")
                ? -1
                : this.held.has("ArrowRight")
                  ? 1
                  : 0;
        });
        this.listen(window, "blur", () => {
            this.pointerClient = null;
            this.updateBrowserCursor();
            this.stopFastForward();
            this.stopReleaseRateHold();
            this.stopMinimapDrag();
            this.mapDrag.cancel();
            this.wheelScroll.reset();
            this.held.clear();
            this.pointer.walkersOnly = false;
            this.pointer.direction = 0;
        });
        this.listen(document, "visibilitychange", () => {
            if (document.hidden) {
                this.pointerClient = null;
                this.updateBrowserCursor();
                this.stopFastForward();
                this.stopReleaseRateHold();
                this.stopMinimapDrag();
                this.mapDrag.cancel();
                this.wheelScroll.reset();
            }
            this.clock.reset();
            this.fade.resetClock();
            this.renderer?.menuScroller.resetClock();
            this.audio.pause(document.hidden);
        });
        this.setScreen(this.definition.greeting?.length ? "greeting" : "menu");
        this.frameId = requestAnimationFrame(this.frame);
    }
    setScreen(screen) {
        if (screen !== this.screen) {
            this.stopFastForward();
            this.stopReleaseRateHold();
            this.stopMinimapDrag();
            this.mapDrag.cancel();
            this.wheelScroll.reset();
        }
        if (screen === "error") {
            this.pendingScreen = null;
            this.outgoingFrame = null;
            this.fade.cancel();
            this.enterScreen(screen);
            return;
        }
        // A level may finish loading before the outgoing screen has faded to black.
        if (this.pendingScreen !== null) {
            this.pendingScreen = screen;
            return;
        }
        if (screen === this.screen) return;
        if (this.screen === "loading" || !this.renderer?.surface) {
            this.enterScreen(screen);
            this.fadeIn();
            return;
        }
        const surface = this.renderer.surface;
        this.outgoingFrame = {
            width: surface.width,
            height: surface.height,
            rgba: surface.rgba.slice(),
        };
        let maximum = 0;
        for (let i = 0; i < surface.rgba.length; i += 4)
            maximum = Math.max(maximum, surface.rgba[i], surface.rgba[i + 1], surface.rgba[i + 2]);
        // The DOS transition waits for every palette entry, including unused colors.
        let paletteMaximum = this.paletteMaximum();
        if (this.fade.direction === "in")
            paletteMaximum = Math.min(paletteMaximum, this.fade.steps * 2);
        maximum = Math.max(paletteMaximum, Math.round((maximum * 63) / 255));
        this.pendingScreen = screen;
        this.fade.start("out", maximum);
        this.clock.reset();
    }
    paletteMaximum() {
        const palettes =
            this.screen === "game"
                ? this.game.palette
                : this.screen === "preview"
                  ? [...this.renderer.menuPalette, ...this.game.palette]
                  : this.renderer.menuPalette;
        return Math.round((Math.max(...palettes.flat()) * 63) / 255);
    }
    fadeIn() {
        if (this.screen === "loading" || !this.renderer) {
            this.fade.cancel();
            return;
        }
        this.fade.start("in", this.paletteMaximum());
    }
    advanceTransition(now) {
        if (!this.fade.advance(now)) return;
        if (this.fade.direction === "out") {
            const screen = this.pendingScreen;
            this.pendingScreen = null;
            this.outgoingFrame = null;
            this.enterScreen(screen);
            this.fadeIn();
            this.fade.advance(now);
        } else {
            this.fade.cancel();
            this.clock.reset();
        }
    }
    enterScreen(screen) {
        if (screen !== this.screen) {
            this.stopFastForward();
            this.stopReleaseRateHold();
            this.mapDrag.cancel();
            this.wheelScroll.reset();
        }
        if (screen === "game" && this.screen !== "game") {
            const special = this.game.level.special;
            let musicIndex = 0;
            if (!special && this.progress.value.advanceMusic) {
                this.progress.value.musicIndex =
                    (this.progress.value.musicIndex + 1) % this.definition.tables.musicOrder.length;
                musicIndex = this.progress.value.musicIndex;
            }
            this.progress.value.advanceMusic = false;
            this.progress.save();
            this.audio.playMusic(
                special
                    ? this.definition.tables.specialMusic[special - 1]
                    : this.definition.tables.musicOrder[musicIndex],
            );
        } else if (screen !== "game") this.audio.stop();
        this.screen = screen;
        if (screen === "menu") this.renderer.menuScroller.reset();
        this.clock.reset();
        this.held.clear();
        if (screen === "game" && (this.pointer.x < 0 || this.pointer.y < 0)) {
            this.pointer.x = 160;
            this.pointer.y = 100;
        }
    }
    fail(error) {
        if (this.disposed) return;
        if (this.onError) {
            this.onError(error);
            return;
        }
        console.error("Unable to load the game:", error);
        this.setScreen("error");
    }
    pointerPosition(client) {
        if (!client) return null;
        const r = this.canvas.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return null;
        const x = (client.clientX - r.left) / r.width;
        const y = (client.clientY - r.top) / r.height;
        const source = this.effect?.sourcePoint(x, y) ?? { x, y };
        return {
            x: Math.floor(source.x * this.canvas.width),
            y: Math.floor(source.y * this.canvas.height),
        };
    }
    movePointer(event, draggingMap = false) {
        if (this.minimapDrag && event.pointerId !== this.minimapDrag.pointerId) return;
        if (this.releaseRateHold && event.pointerId !== this.releaseRateHold.pointerId) return;
        this.pointerClient = { clientX: event.clientX, clientY: event.clientY };
        const position = this.updateBrowserCursor();
        if (!position) return;
        this.pointer.x = position.x;
        this.pointer.y = position.y;
        this.pointer.walkersOnly = event.shiftKey;
        this.updateFastForward(event);
        if (draggingMap) return;
        if (
            this.releaseRateHold &&
            (!(event.buttons & 1) || this.releaseRateButton() !== this.releaseRateHold.delta)
        )
            this.stopReleaseRateHold(event);
        if (
            event.type === "pointermove" &&
            event.button === 1 &&
            event.buttons & 4 &&
            this.mapDrag.start(event)
        ) {
            this.stopMinimapDrag();
            return;
        }
        if (this.minimapDrag) {
            if (event.buttons & 1) this.scrollMinimap(this.minimapDrag.offset);
            else this.stopMinimapDrag();
        }
        // A second mouse button press emits pointermove rather than pointerdown.
        if (
            this.screen === "game" &&
            event.type === "pointermove" &&
            event.button === 0 &&
            (event.buttons & 3) === 3
        ) {
            if (!this.minimapDrag && !this.startMinimapDrag(event)) {
                this.click(0);
                this.startReleaseRateHold(event);
            }
        }
    }
    releaseRateButton() {
        const { x, y } = this.pointer;
        if (!this.isPointerInBounds() || x >= 32 || y < 176) return 0;
        return x < 16 ? -1 : 1;
    }
    startReleaseRateHold(event) {
        const delta = this.releaseRateButton();
        if (
            this.releaseRateHold ||
            this.screen !== "game" ||
            this.fade.active ||
            event.button !== 0 ||
            !delta
        )
            return;
        this.releaseRateHold = {
            pointerId: event.pointerId,
            delta,
            nextRepeat: performance.now() + RELEASE_RATE_REPEAT_DELAY,
        };
        this.canvas.setPointerCapture(event.pointerId);
    }
    repeatReleaseRate(now) {
        const hold = this.releaseRateHold;
        if (!hold) return;
        if (this.screen !== "game" || this.fade.active || this.releaseRateButton() !== hold.delta) {
            this.stopReleaseRateHold();
            return;
        }
        if (now < hold.nextRepeat) return;
        const count = 1 + Math.floor((now - hold.nextRepeat) / RELEASE_RATE_REPEAT_INTERVAL);
        this.game.changeRate(hold.delta * count);
        hold.nextRepeat += count * RELEASE_RATE_REPEAT_INTERVAL;
    }
    stopReleaseRateHold(event) {
        const hold = this.releaseRateHold;
        if (!hold || (event && event.pointerId !== hold.pointerId)) return;
        this.releaseRateHold = null;
        this.releasePointer(hold.pointerId);
    }
    updateFastForward(event) {
        if (event.pointerId === undefined) return;
        if (this.fastForwardPointer !== null) {
            if (!(event.buttons & 2)) this.stopFastForward(event);
        } else if (
            this.screen === "game" &&
            !this.fade.active &&
            event.buttons & 2 &&
            this.isPointerInBounds()
        ) {
            this.fastForwardPointer = event.pointerId;
            this.fastForwardStartedAt = performance.now();
            this.canvas.setPointerCapture(event.pointerId);
        }
    }
    stopFastForward(event) {
        const pointerId = this.fastForwardPointer;
        if (pointerId === null || (event && event.pointerId !== pointerId)) return;
        this.fastForwardPointer = null;
        this.fastForwardStartedAt = 0;
        this.releasePointer(pointerId);
    }
    releasePointer(pointerId) {
        if (
            this.fastForwardPointer === pointerId ||
            this.minimapDrag?.pointerId === pointerId ||
            this.releaseRateHold?.pointerId === pointerId ||
            this.mapDrag.ownsPointer(pointerId)
        )
            return;
        if (this.canvas.hasPointerCapture(pointerId)) this.canvas.releasePointerCapture(pointerId);
    }
    updateBrowserCursor() {
        const position = this.pointerPosition(this.pointerClient);
        const inside =
            position &&
            position.x >= 0 &&
            position.y >= 0 &&
            position.x < this.canvas.width &&
            position.y < this.canvas.height;
        this.canvas.style.cursor = inside ? "none" : "default";
        return position;
    }
    isPointerInBounds() {
        const { x, y } = this.pointer;
        return x >= 0 && y >= 0 && x < this.canvas.width && y < this.canvas.height;
    }
    startMinimapDrag(event) {
        const { x, y } = this.pointer;
        if (
            this.screen !== "game" ||
            this.fade.active ||
            event.button !== 0 ||
            x < MINIMAP.x ||
            x >= MINIMAP.x + MINIMAP.width ||
            y < MINIMAP.y ||
            y >= MINIMAP.y + MINIMAP.height
        )
            return false;
        const left = minimapViewportX(this.game.view);
        // Grab the rectangle where it was pressed; clicks elsewhere center it on the pointer.
        const offset =
            x >= left && x < left + MINIMAP.viewportWidth
                ? minimapCameraX(x) - this.game.view
                : MINIMAP_CENTER_OFFSET;
        this.minimapDrag = { pointerId: event.pointerId, offset };
        this.canvas.setPointerCapture(event.pointerId);
        this.scrollMinimap(offset);
        return true;
    }
    scrollMinimap(offset = MINIMAP_CENTER_OFFSET) {
        this.game.view = Math.round(minimapCameraX(this.pointer.x) - offset);
    }
    stopMinimapDrag(event) {
        const drag = this.minimapDrag;
        if (!drag || (event && event.pointerId !== drag.pointerId)) return;
        this.minimapDrag = null;
        this.releasePointer(drag.pointerId);
    }
    async preview(index = this.levelIndex) {
        const ticket = ++this.loadingId;
        this.setScreen("loading");
        try {
            const level = await loadLevel(this.repository, index),
                game = await GameSession.create(this.repository, level, this.main, this.audio);
            if (ticket !== this.loadingId) return;
            this.game = game;
            this.levelIndex = index;
            this.rating = this.campaign.ratingIndex(index);
            this.progress.select(index);
            this.setScreen("preview");
        } catch (error) {
            if (ticket === this.loadingId) this.fail(error);
        }
    }
    changeRating(delta) {
        this.rating = Math.max(0, Math.min(this.campaign.ratings.length - 1, this.rating + delta));
        this.levelIndex = this.campaign.ratings[this.rating].first;
        this.progress.select(this.levelIndex);
    }
    toggleAudio() {
        this.audio.mode = { 0: 1, 1: 3, 3: 0 }[this.audio.mode] ?? 0;
        this.progress.value.audio = this.audio.mode;
        this.progress.save();
    }
    setInput(mode) {
        this.inputMode = mode;
        this.progress.value.inputMode = mode;
        this.progress.save();
        this.setScreen("menu");
    }
    enterCode() {
        this.codeResult = this.codes.decode(this.code);
        this.codeError = !this.codeResult;
        if (this.codeResult) {
            this.levelIndex = this.codeResult.level;
            this.rating = this.campaign.ratingIndex(this.levelIndex);
            this.progress.value.variant = this.codeResult.variant;
            this.progress.select(this.levelIndex);
        }
    }
    next() {
        if (this.game.passed && this.game.level.index === this.campaign.levelCount - 1) {
            if (this.definition.ending?.completionInResults) return this.preview(0);
            this.setScreen("congratulations");
            return;
        }
        return this.preview(this.game.passed ? this.game.level.index + 1 : this.game.level.index);
    }
    exit() {
        if (this.onExit) this.onExit();
        else this.setScreen("quit");
    }
    click(button) {
        if (this.fade.active || !this.isPointerInBounds()) return;
        const { x, y } = this.pointer;
        if (this.screen === "greeting") this.setScreen("menu");
        else if (this.screen === "menu") {
            if (y >= 120 && y < 181) {
                if (x >= 68 && x < 188) this.preview();
                else if (x >= 196 && x < 316) {
                    this.code = "";
                    this.codeError = false;
                    this.codeResult = null;
                    this.setScreen("code");
                } else if (x >= 324 && x < 444) this.toggleAudio();
                else if (x >= 452 && x < 572)
                    this.changeRating(
                        button === 2
                            ? -1
                            : this.rating === this.campaign.ratings.length - 1
                              ? -this.rating
                              : 1,
                    );
            } else if (y >= 197 && y < 258) {
                if (x >= 196 && x < 316) this.exit();
                else if (x >= 324 && x < 444) this.setScreen("input");
            } else this.preview();
        } else if (this.screen === "preview") {
            if (button === 2) this.setScreen("menu");
            else this.setScreen("game");
        } else if (this.screen === "results") {
            if (button === 2) this.setScreen("menu");
            else this.next();
        } else if (this.screen === "code" && this.codeResult) this.preview();
        else if (this.screen === "congratulations" || this.screen === "quit") {
            this.levelIndex = 0;
            this.rating = 0;
            this.setScreen("menu");
        } else if (this.screen === "input") {
            const choice = Math.floor((y - 144) / 32);
            if (choice >= 0 && choice < 3) this.setInput(["Mouse", "Joystick", "Keyboard"][choice]);
        } else if (this.screen === "game") {
            if (y < 160 && button === 0)
                this.game.assign(
                    this.game.select(x, y, this.pointer.walkersOnly, this.pointer.direction),
                );
            else if (y >= 176 && button === 0) {
                const slot = Math.floor(x / 16);
                if (slot === 0) this.game.changeRate(-1);
                else if (slot === 1) this.game.changeRate(1);
                else if (slot >= 2 && slot <= 9) this.game.selectSkill(slot - 2);
                else if (slot === 10) this.game.paused = !this.game.paused;
                else if (slot === 11) {
                    const now = performance.now();
                    if (now - this.nukeClick < (5 * 1000) / 17) this.game.nuke();
                    this.nukeClick = now;
                } else if (x >= 208) this.scrollMinimap();
            }
        }
    }
    onKey(event) {
        if (event.code === "Tab") return;
        this.audio.unlock();
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        const key = event.key,
            code = event.code;
        if (
            [
                "F1",
                "F2",
                "F3",
                "F4",
                "F5",
                "F6",
                "F7",
                "F8",
                "F9",
                "F10",
                "F11",
                "F12",
                "ArrowUp",
                "ArrowDown",
                "ArrowLeft",
                "ArrowRight",
                "Space",
            ].includes(code)
        )
            event.preventDefault();
        this.held.add(code);
        this.pointer.walkersOnly = event.shiftKey;
        this.pointer.direction = this.held.has("ArrowLeft")
            ? -1
            : this.held.has("ArrowRight")
              ? 1
              : 0;
        if (this.fade.active) return;
        if (this.screen === "greeting") {
            this.setScreen("menu");
            return;
        }
        if (this.screen === "code") {
            if (key === "Escape") {
                this.setScreen("menu");
                return;
            }
            if (key === "Enter") {
                if (this.codeResult) this.setScreen("menu");
                else this.enterCode();
                return;
            }
            if (key === "Backspace" || key === "Delete") {
                this.code = this.code.slice(0, -1);
                this.codeResult = null;
                this.codeError = false;
                event.preventDefault();
            } else if (/^[a-zA-Z]$/.test(key) && this.code.length < 10) {
                this.code += key.toUpperCase();
                this.codeResult = null;
                this.codeError = false;
            }
            return;
        }
        if (this.screen === "menu") {
            if (code === "F1" || code === "Space" || key === "Enter") this.preview();
            else if (code === "F2") {
                this.code = "";
                this.codeResult = null;
                this.codeError = false;
                this.setScreen("code");
            } else if (code === "F3") this.toggleAudio();
            else if (code === "F4") this.setScreen("input");
            else if (["ArrowRight", "Equal", "Backquote"].includes(code)) this.changeRating(1);
            else if (["ArrowLeft", "Minus"].includes(code)) this.changeRating(-1);
            else if (key === "Escape") this.exit();
        } else if (this.screen === "preview") {
            if (key === "Escape") this.setScreen("menu");
            else if (code === "Space" || key === "Enter") this.setScreen("game");
        } else if (this.screen === "results") {
            if (code === "Space") this.next();
            else if (key === "Enter" || key === "Escape") this.setScreen("menu");
        } else if (this.screen === "input") {
            if (["1", "2", "3"].includes(key))
                this.setInput(["Mouse", "Joystick", "Keyboard"][Number(key) - 1]);
            else if (key === "Escape") this.setScreen("menu");
        } else if (this.screen === "game") {
            if (/^F([1-9]|10)$/.test(code)) {
                const n = Number(code.slice(1));
                if (n <= 2) this.game.changeRate(n === 1 ? -1 : 1);
                else this.game.selectSkill(n - 3);
            } else if ((key === "p" || code === "F11") && !event.repeat) {
                this.game.paused = !this.game.paused;
                this.clock.reset();
            } else if (code === "F12" && !event.repeat) {
                const now = performance.now();
                if (now - this.nukeClick < (5 * 1000) / 17) this.game.nuke();
                this.nukeClick = now;
            } else if (key === "Escape") {
                this.game.ended = true;
                this.finish();
            } else if (key === "z") this.game.selectSkill((this.game.selectedSkill + 7) % 8);
            else if (key === "x") this.game.selectSkill((this.game.selectedSkill + 1) % 8);
            else if (code === "Space")
                this.game.assign(
                    this.game.select(
                        this.pointer.x,
                        this.pointer.y,
                        this.pointer.walkersOnly,
                        this.pointer.direction,
                    ),
                );
        } else if (this.screen === "congratulations" || this.screen === "quit") {
            this.levelIndex = 0;
            this.rating = 0;
            this.setScreen("menu");
        }
    }
    finish() {
        this.audio.stop();
        if (this.game.passed) {
            this.progress.value.advanceMusic = true;
            this.progress.complete(this.game.level.index, this.game.percent);
            this.levelIndex = this.progress.value.level;
            this.rating = this.campaign.ratingIndex(this.levelIndex);
        }
        this.nextCode =
            this.game.level.index < this.campaign.levelCount - 1
                ? this.codes.encode(
                      this.game.level.index + 1,
                      this.game.percent,
                      this.progress.value.variant,
                  )
                : "";
        const completed =
            this.game.passed && this.game.level.index === this.campaign.levelCount - 1;
        this.setScreen(
            completed && this.definition.ending?.showResults === false
                ? "congratulations"
                : "results",
        );
    }
    tick() {
        if (this.fade.active || this.screen !== "game") return;
        if (this.inputMode === "Keyboard") {
            if (this.held.has("ArrowLeft")) this.pointer.x = Math.max(0, this.pointer.x - 3);
            if (this.held.has("ArrowRight")) this.pointer.x = Math.min(319, this.pointer.x + 3);
            if (this.held.has("ArrowUp")) this.pointer.y = Math.max(0, this.pointer.y - 3);
            if (this.held.has("ArrowDown")) this.pointer.y = Math.min(199, this.pointer.y + 3);
        }
        if (this.inputMode === "Joystick") this.pollGamepad();
        if (
            this.edgeScroll &&
            !this.minimapDrag &&
            !this.mapDrag.active &&
            this.isPointerInBounds() &&
            this.pointer.y < 160
        ) {
            if (this.pointer.x < 8) this.game.view -= 8;
            else if (this.pointer.x >= 312) this.game.view += 8;
        }
        this.game.tick();
        if (this.game.ended) this.finish();
    }
    pollGamepad() {
        const pad = navigator.getGamepads?.().find(Boolean);
        if (!pad) return;
        this.pointer.x = Math.max(
            0,
            Math.min(319, this.pointer.x + Math.round((pad.axes[0] ?? 0) * 4)),
        );
        this.pointer.y = Math.max(
            0,
            Math.min(199, this.pointer.y + Math.round((pad.axes[1] ?? 0) * 4)),
        );
        const pressed = pad.buttons[0]?.pressed;
        if (pressed && !this.gamepadPressed) this.click(0);
        this.gamepadPressed = pressed;
    }
    simulationSpeed() {
        let frequency = RULES.ticksPerSecond;
        if (this.screen === "game") {
            if (this.game.level.superLemming)
                frequency = this.definition.levels.superLemmingUpdatesPerSecond ?? frequency;
            if (this.fastForwardPointer !== null)
                frequency = Math.max(frequency, FAST_FORWARD_UPDATES_PER_SECOND);
        }
        return frequency / RULES.ticksPerSecond;
    }
    frame(now) {
        if (this.disposed) return;
        try {
            if (!document.hidden) {
                this.advanceTransition(now);
                this.repeatReleaseRate(now);
                if (this.fade.active) this.clock.reset();
                else this.clock.advance(now, () => this.tick(), this.simulationSpeed());
                if (
                    this.screen === "greeting" &&
                    !this.fade.active &&
                    Array.from(globalThis.navigator?.getGamepads?.() ?? []).some((pad) =>
                        pad?.buttons.some((button) => button.pressed),
                    )
                )
                    this.setScreen("menu");
                this.renderScreen(now);
            }
        } catch (error) {
            this.fail(error);
            return;
        }
        this.frameId = requestAnimationFrame(this.frame);
    }
    renderScreen(now) {
        if (this.outgoingFrame) {
            const frame = this.outgoingFrame;
            this.renderer.begin(frame.width, frame.height).rgba.set(frame.rgba);
            this.renderer.present();
        } else if (this.screen === "greeting") this.renderer.greeting();
        else if (this.screen === "menu") this.renderer.menu(this, now);
        else if (this.screen === "preview") this.renderer.preview(this.game);
        else if (this.screen === "game")
            this.renderer.game(this.game, this.pointer, {
                fastForward: this.fastForwardPointer !== null,
                elapsed: now - this.fastForwardStartedAt,
            });
        else if (this.screen === "results")
            this.renderer.results(this.game, this.nextCode, this.inputMode);
        else if (this.screen === "code") this.renderer.code(this, now);
        else if (this.screen === "input") this.renderer.input(this);
        else if (this.screen === "congratulations") this.renderer.congratulations(this.inputMode);
        else if (this.screen === "quit") {
            this.renderer.begin(640, 350);
            this.renderer.text(`Thanks for playing ${this.definition.title}`, 320, 160, {
                center: true,
            });
            this.renderer.present();
        } else if (this.screen === "loading") {
            this.renderer.begin(640, 350);
            this.renderer.present();
        }
        this.updateBrowserCursor();
    }
    destroy() {
        if (this.disposed) return;
        this.disposed = true;
        this.loadingId++;
        this.stopFastForward();
        this.stopReleaseRateHold();
        this.stopMinimapDrag();
        this.mapDrag.cancel();
        this.wheelScroll.reset();
        cancelAnimationFrame(this.frameId);
        for (const remove of this.listeners) remove();
        this.audio.destroy();
        this.canvas.style.cursor = "default";
    }
}
