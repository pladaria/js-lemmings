import { FixedClock } from "../../platform/clock.mjs";
import { TribesResources } from "./assets/resources.mjs";
import { TribesAudio } from "./audio.mjs";
import { TribesProgress, TribesPreferences } from "./progress.mjs";
import { TribesRandom } from "./random.mjs";
import { TribesSimulation } from "./simulation.mjs";
import { TribesGameInput } from "./input.mjs";
import { TribesCanvas } from "./graphics/canvas.mjs";
import { TribesTextGraphics } from "./graphics/text.mjs";
import { TribesGameplayGraphics } from "./graphics/gameplay.mjs";
import { TribesPaletteFade } from "./graphics/palette.mjs";
import { createTribesScene } from "./frontend/index.mjs";
import { MapDrag } from "../../platform/map-drag.mjs";
import { WheelScroll } from "../../platform/wheel-scroll.mjs";

// BIOS mode 13h's 25.175 MHz dot clock, 800 clocks/line and 449 lines/retrace.
// L2:03ea waits four retraces per presentation; the countdown separately divides by fifteen.
export const TRIBES_RETRACE_HZ = 25_175_000 / (800 * 449);

/** Native Tribes lifecycle. All game state is owned here, independently of the classic engine. */
export class TribesGame {
    constructor(
        canvas,
        {
            definition,
            effect = null,
            onExit = null,
            onError = null,
            storage,
            fetch: fetchResource,
            musicVolume = 0.75,
            effectsVolume = 1,
        } = {},
    ) {
        this.canvas = canvas;
        this.definition = definition;
        this.effect = effect;
        this.onExit = onExit;
        this.onError = onError;
        this.resources = new TribesResources(definition, { fetch: fetchResource });
        this.progress = new TribesProgress({ storage, ...definition.progress });
        this.preferences = new TribesPreferences({ storage, ...definition.preferences });
        this.audio = new TribesAudio({ musicVolume, effectsVolume });
        this.audio.configure(this.preferences.value);
        this.random = new TribesRandom(definition.tables.randomSeed);
        this.clock = new FixedClock(TRIBES_RETRACE_HZ);
        this.disposed = false;
        this.loading = false;
        this.loadId = 0;
        this.listeners = [];
        this.screen = "loading";
        this.pointer = { x: 160, y: 100 };
        this.pointerClient = null;
        this.input = {
            pointer: null,
            leftHeld: false,
            leftPressed: false,
            pointerPress: null,
            mapDragging: false,
            escape: false,
            keys: [],
            codes: [],
            held: new Set(),
        };
        this.primaryPointer = null;
        this.fastForwardPointer = null;
        this.mapDrag = new MapDrag(canvas, {
            enabled: () =>
                !this.disposed && this.screen === "game" && !this.loading && !this.transition,
            position: (event) => this.pointerPosition(event),
            canPan: () => this.gameInput.canPan(this.input.pointer),
            onTap: () => {
                if (this.fastForwardPointer === null) this.gameInput.setFastForward(false);
            },
            getView: () => this.world.camera,
            setView: ({ x, y }) => this.world.panTo(x, y),
            limits: () => this.world.level.bounds,
            releasePointer: (pointerId) => this.releasePointer(pointerId),
        });
        this.wheelScroll = new WheelScroll(canvas, {
            getView: () => this.world.camera,
            setView: ({ x, y }) => this.world.panTo(x, y),
            limits: () => this.world.level.bounds,
        });
        this.untilStep = 1;
        this.frame = this.frame.bind(this);
    }

    async start() {
        try {
            await this.initialize();
        } catch (error) {
            if (!this.disposed || error.name !== "AbortError") throw error;
        }
    }

    async initialize() {
        const [art, common] = await Promise.all([
            this.resources.loadInterface(),
            this.resources.loadCommon(),
        ]);
        if (this.disposed) return;
        await this.audio.load(this.resources.repository);
        if (this.disposed) return;
        this.art = art;
        this.common = common;
        this.text = new TribesTextGraphics(art, this.definition.tables);
        this.presenter = new TribesCanvas(this.canvas, this.effect);
        this.installInput();
        await this.show("menu");
        if (this.disposed) return;
        this.audio.unlock();
        this.render();
        this.frameId = requestAnimationFrame(this.frame);
    }

    listen(target, event, callback, options) {
        target.addEventListener(event, callback, options);
        this.listeners.push(() => target.removeEventListener(event, callback, options));
    }

    installInput() {
        const move = (event) => {
            this.pointerClient = { clientX: event.clientX, clientY: event.clientY };
            this.updateBrowserCursor();
        };
        this.listen(this.canvas, "pointerenter", move);
        this.listen(this.canvas, "pointermove", (event) => {
            move(event);
            this.updateFastForward(event);
            // Mouse button chords arrive as pointermove rather than a second pointerdown.
            if (
                event.pointerType !== "touch" &&
                ((event.button === 1 && event.buttons & 4) ||
                    (event.button === 0 && (event.buttons & 3) === 3)) &&
                !this.mapDrag.active &&
                this.mapDrag.start(event)
            ) {
                this.input.leftHeld = false;
                this.gameInput.fanHeld = false;
            }
            this.mapDrag.move(event);
            this.input.mapDragging = this.mapDrag.panning;
        });
        this.listen(this.canvas, "pointerleave", () => {
            this.pointerClient = null;
            this.updateBrowserCursor();
        });
        this.listen(this.canvas, "pointerdown", (event) => {
            this.audio.unlock();
            event.preventDefault();
            this.canvas.focus();
            move(event);
            this.updateFastForward(event);
            if (event.button === 2) return;
            if (this.mapDrag.start(event)) {
                this.input.mapDragging = this.mapDrag.panning;
                this.input.leftHeld = false;
                this.gameInput.fanHeld = false;
                return;
            }
            if (event.button !== 0 || this.primaryPointer !== null || !this.input.pointer) return;
            this.primaryPointer = event.pointerId;
            this.input.leftHeld = true;
            this.input.leftPressed = true;
            if (this.screen === "game") {
                const point = { ...this.input.pointer },
                    origin = this.world.viewportOrigin;
                this.input.pointerPress = {
                    point,
                    world: { x: point.x + origin.x, y: point.y + origin.y },
                };
            }
            this.canvas.setPointerCapture(event.pointerId);
        });
        const end = (event) => {
            this.mapDrag.end(event);
            this.input.mapDragging = this.mapDrag.panning;
            if (!(event.buttons & 2) || event.type !== "pointerup") this.stopFastForward(event);
            if (
                this.primaryPointer === event.pointerId &&
                (!(event.buttons & 1) || event.type !== "pointerup")
            ) {
                this.primaryPointer = null;
                this.input.leftHeld = false;
                if (!this.mapDrag.ownsPointer(event.pointerId))
                    this.mapDrag.release(event.pointerId);
            }
        };
        for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
            this.listen(this.canvas, type, end);
        this.listen(window, "pointerup", end);
        this.listen(this.canvas, "contextmenu", (event) => event.preventDefault());
        this.listen(this.canvas, "auxclick", (event) => {
            if (event.button === 1) event.preventDefault();
        });
        this.listen(
            this.canvas,
            "wheel",
            (event) => {
                if (
                    this.screen !== "game" ||
                    this.loading ||
                    this.transition ||
                    event.ctrlKey ||
                    (!event.deltaX && !event.deltaY)
                )
                    return;
                move(event);
                if (!this.input.pointer) return;
                event.preventDefault();
                this.wheelScroll.scroll(event);
            },
            { passive: false },
        );
        this.listen(window, "keydown", (event) => {
            if (
                event.target !== this.canvas &&
                /INPUT|BUTTON|SELECT|TEXTAREA/.test(event.target?.tagName ?? "")
            )
                return;
            this.audio.unlock();
            if (/^(F[1-8]|Arrow.+|Space|Escape|Enter|Key[ZXSP])$/.test(event.code))
                event.preventDefault();
            this.input.held.add(event.code);
            this.input.keys.push(event.key);
            this.input.codes.push(event.code);
            if (event.code === "Escape") this.input.escape = true;
        });
        this.listen(window, "keyup", (event) => this.input.held.delete(event.code));
        this.listen(window, "blur", () => this.clearInput(true));
        this.listen(document, "visibilitychange", () => {
            this.audio.visibility(document.hidden);
            this.clearInput(document.hidden);
            this.clock.reset();
        });
    }

    clearInput(all = false) {
        this.input.leftPressed = false;
        this.input.pointerPress = null;
        this.input.escape = false;
        this.input.keys = [];
        this.input.codes = [];
        if (all) {
            this.cancelPointers();
            this.input.held.clear();
            this.pointerClient = null;
            this.updateBrowserCursor();
        }
    }

    cancelPointers() {
        this.stopFastForward();
        this.mapDrag.cancel();
        this.wheelScroll.reset();
        const pointerId = this.primaryPointer;
        this.primaryPointer = null;
        this.input.leftHeld = false;
        this.input.leftPressed = false;
        this.input.pointerPress = null;
        this.input.mapDragging = false;
        if (this.gameInput) this.gameInput.fanHeld = false;
        if (pointerId !== null) this.mapDrag.release(pointerId);
    }

    releasePointer(pointerId) {
        if (
            this.primaryPointer === pointerId ||
            this.fastForwardPointer === pointerId ||
            this.mapDrag.ownsPointer(pointerId)
        )
            return;
        if (this.canvas.hasPointerCapture(pointerId)) this.canvas.releasePointerCapture(pointerId);
    }

    updateFastForward(event) {
        if (event.pointerType === "touch") return;
        if (!(event.buttons & 2)) {
            this.stopFastForward(event);
            return;
        }
        if (
            this.fastForwardPointer !== null ||
            this.disposed ||
            this.screen !== "game" ||
            this.loading ||
            this.transition ||
            this.gameInput.paused ||
            !this.input.pointer
        )
            return;
        this.fastForwardPointer = event.pointerId;
        this.gameInput.setFastForward(true);
        this.canvas.setPointerCapture(event.pointerId);
    }

    stopFastForward(event) {
        const pointerId = this.fastForwardPointer;
        if (pointerId === null || (event && event.pointerId !== pointerId)) return;
        this.fastForwardPointer = null;
        this.gameInput.setFastForward(false);
        this.releasePointer(pointerId);
    }

    pointerPosition(client) {
        const bounds = this.canvas.getBoundingClientRect();
        if (!client || !bounds.width || !bounds.height) return null;
        const x = (client.clientX - bounds.left) / bounds.width;
        const y = (client.clientY - bounds.top) / bounds.height;
        const point = this.effect?.sourcePoint(x, y) ?? { x, y };
        return { x: point.x * 320, y: point.y * 200 };
    }

    updateBrowserCursor() {
        const point = this.pointerPosition(this.pointerClient);
        if (!point) {
            this.canvas.style.cursor = "default";
            this.input.pointer = null;
            return null;
        }
        const inside = point.x >= 0 && point.x <= 320 && point.y >= 0 && point.y <= 200;
        this.canvas.style.cursor = inside ? "none" : "default";
        this.input.pointer = inside ? { x: Math.floor(point.x), y: Math.floor(point.y) } : null;
        if (this.input.pointer) Object.assign(this.pointer, this.input.pointer);
        return this.input.pointer;
    }

    async show(screen, data = undefined) {
        this.cancelPointers();
        const ticket = ++this.loadId;
        this.loading = true;
        if (screen === "intro" || this.screen === "intro") this.audio.silence();
        const scene = await createTribesScene(screen, {
            resources: this.resources,
            text: this.text,
            progress: this.progress,
            preferences: this.preferences,
            audio: this.audio,
            data,
        });
        if (this.disposed || ticket !== this.loadId) return;
        if (this.preferences.value.mono && scene.targetPalette) {
            this.makeMonochrome(scene.palette);
            this.makeMonochrome(scene.targetPalette);
        }
        this.scene = scene;
        scene.audio = this.audio;
        if (screen === "menu" && !this.mainTunePlayed) {
            this.mainTunePlayed = true;
            this.audio.playTune("main");
        } else if (screen === "ark") this.audio.playTune("ending");
        else if (!screen.startsWith("credits-")) this.audio.stopMusic();
        this.screen = screen;
        this.loading = false;
        this.untilStep = 1;
        this.clearInput();
        this.clock.reset();
    }

    makeMonochrome(palette) {
        for (let offset = 0; offset < palette.length; offset += 3) {
            const gray =
                ((palette[offset] * 76 + palette[offset + 1] * 151 + palette[offset + 2] * 28) >>
                    8) &
                63;
            palette.fill(gray, offset, offset + 3);
        }
    }

    async briefing(level = this.progress.firstUnfinishedLevel(this.progress.campaign.tribe)) {
        const tribe = this.progress.campaign.tribe;
        const ticket = ++this.loadId;
        this.loading = true;
        const world = await this.resources.loadLevel(tribe * 10 + level, {
            mono: this.preferences.value.mono,
        });
        if (this.disposed || ticket !== this.loadId) return;
        this.progress.select(tribe, level);
        this.world = world;
        const population = this.progress.entryPopulation(tribe, level);
        const medal = this.progress.campaign.records[tribe * 10 + level].medal;
        if (this.screen === "briefing") {
            this.scene.setLevel(world, level, population, medal);
            if (this.preferences.value.mono) {
                this.makeMonochrome(this.scene.palette);
                this.makeMonochrome(this.scene.targetPalette);
            }
            this.loading = false;
        } else
            await this.show("briefing", {
                world,
                tribe,
                level,
                population,
                medal,
                maximum: this.progress.unlockedLevels(tribe) - 1,
            });
        this.clearInput();
        this.clock.reset();
    }

    startLevel(population, practice = false) {
        this.cancelPointers();
        this.outlineRetraces = 0;
        this.audio.silence();
        this.audio.setTribe(this.world.level.style);
        this.loading = false;
        this.practice = practice;
        this.simulation = new TribesSimulation(this.world, {
            tables: this.definition.tables,
            population,
            audio: this.audio,
            random: this.random,
        });
        this.gameInput = new TribesGameInput(this.simulation);
        this.gameGraphics = new TribesGameplayGraphics(
            this.common,
            this.art,
            this.definition.tables,
        );
        this.fade = new TribesPaletteFade(this.world.palette);
        this.screen = "game";
        this.untilStep = 1;
        this.clearInput();
        this.clock.reset();
    }

    async finish() {
        if (this.practice) return this.show("menu");
        const { tribe, level } = this.progress.campaign;
        const { saved, population } = this.simulation;
        const { allowedLoss } = this.world.level;
        this.pendingResult = { tribe, level, saved };
        this.audio.silence();
        return this.show("results", {
            saved,
            population,
            allowedLoss,
            finalLevel: this.progress.canAward(tribe, level),
        });
    }

    async dispatch(action) {
        if (this.disposed) return;
        const { screen } = action;
        if (this.screen === "results" && this.pendingResult) {
            // L2:0cf7 skips recording when Escape aborts MEDALS.GAL.
            if (action.resultMedal !== undefined) {
                const { tribe, level, saved } = this.pendingResult;
                this.progress.recordResult(tribe, level, saved, action.resultMedal);
            }
            this.pendingResult = null;
        }
        if (action.preferences) {
            const previous = this.preferences.value.input;
            this.preferences.update(action.preferences);
            this.audio.configure(this.preferences.value);
            if (previous !== "joystick" && action.preferences.input === "joystick")
                return this.show("joystick");
        }
        if (action.calibrate) this.joystickCenter = this.gamepadAxes ?? [0, 0];
        if (screen === "exit" || screen === "quit") return this.onExit?.();
        if (screen === "finish") return this.finish();
        if (screen === "restart") {
            const population = this.simulation.population;
            this.world.restart();
            return this.startLevel(population, this.practice);
        }
        if (screen === "play") {
            if (action.tribe !== undefined) this.progress.select(action.tribe, 0);
            return this.briefing();
        }
        if (screen === "briefing-level" || screen === "retry")
            return this.briefing(action.level ?? this.progress.campaign.level);
        if (screen === "next") return this.briefing(this.progress.campaign.level + 1);
        if (screen === "game")
            return this.startLevel(
                this.progress.entryPopulation(
                    this.progress.campaign.tribe,
                    this.progress.campaign.level,
                ),
            );
        if (screen === "practice-game") {
            const ticket = ++this.loadId;
            this.loading = true;
            const world = await this.resources.loadLevel(900 + action.tribe, {
                mono: this.preferences.value.mono,
            });
            if (this.disposed || ticket !== this.loadId) return;
            world.level = {
                ...world.level,
                skills: action.skills,
                skillCounts: action.skills.map((skill) => (skill ? 20 : 0)),
            };
            this.world = world;
            this.loading = false;
            return this.startLevel(60, true);
        }
        if (screen === "save-slot") {
            this.progress.saveSlot(action.slot, action.name);
            return this.show("menu");
        }
        if (screen === "load-slot") {
            if (!this.progress.loadSlot(action.slot)) this.progress.resetCampaign();
            return this.show("menu");
        }
        if (screen === "awards")
            return this.show(
                "awards",
                this.screen === "results" ? { tribe: this.progress.campaign.tribe } : {},
            );
        if (screen === "completion-check") {
            const ending = this.progress.completion();
            return this.show("tribes", { ending });
        }
        return this.show(screen);
    }

    tick() {
        if (this.screen === "game" && ++this.outlineRetraces % 4 === 0)
            this.fade.cycleOutline(this.transition?.palette ?? this.fade.colors);
        if (this.transition) {
            if (this.transition.loading) return;
            if (this.transition.game) {
                this.pollGamepad();
                this.gameInput.sampleFan();
            }
            if (--this.untilStep > 0) return;
            this.untilStep = this.transition.interval;
            if (this.transition.game) {
                // The original keeps simulating during its palette fade, including late rescues.
                this.gameInput.step(this.input, { continueAfterEnd: true });
                this.clearInput();
            }
            let changed = false;
            for (let index = 0; index < this.transition.palette.length; index++) {
                const color = this.transition.palette[index];
                if (color) {
                    this.transition.palette[index] = Math.max(0, color - this.transition.increment);
                    changed = true;
                }
            }
            if (!changed) {
                const transition = this.transition;
                transition.loading = true;
                this.dispatch(transition.action)
                    .then(() => {
                        if (!this.disposed && this.transition === transition)
                            this.transition = null;
                    })
                    .catch((error) => this.fail(error));
            }
            return;
        }
        if (this.loading) return;
        this.pollGamepad();
        if (this.screen === "game") this.gameInput.sampleFan(this.input);
        if (--this.untilStep > 0) return;
        this.untilStep = this.screen === "game" ? 4 : (this.scene.interval ?? 1);
        if (this.screen === "game") {
            this.fade.step();
            const screen = this.gameInput.step(this.input);
            if (screen) this.change({ screen });
        } else {
            const action = this.scene.step(this.input);
            this.scene.playAudio?.(this.audio);
            if (action) {
                this.change(action);
            }
        }
        this.clearInput();
    }

    change(action) {
        this.cancelPointers();
        this.loading = true;
        if (action.screen === "briefing-level") {
            this.dispatch(action).catch((error) => this.fail(error));
            return;
        }
        const game = this.screen === "game";
        if (game) this.render();
        const source = game ? this.gameGraphics.surface : this.scene.surface;
        this.transition = {
            action,
            game,
            interval: game ? 4 : (this.scene.interval ?? 1),
            increment: game ? 4 : 2,
            palette: Uint8Array.from(game ? this.fade.colors : this.scene.palette),
            surface: { ...source, pixels: source.pixels.slice(), rgba: source.rgba },
        };
        this.untilStep = 1;
    }

    pollGamepad() {
        if (this.preferences.value.input !== "joystick") return;
        const pad = Array.from(globalThis.navigator?.getGamepads?.() ?? []).find(Boolean);
        if (!pad) return;
        this.gamepadAxes = [pad.axes[0] ?? 0, pad.axes[1] ?? 0];
        const speed = [4, 3, 2][this.preferences.value.sensitivity];
        for (let axis = 0; axis < 2; axis++) {
            const value = this.gamepadAxes[axis] - (this.joystickCenter?.[axis] ?? 0);
            const key = axis ? "y" : "x";
            if (Math.abs(value) > 0.2)
                this.pointer[key] = Math.max(
                    0,
                    Math.min(axis ? 200 : 320, this.pointer[key] + Math.round(value * speed)),
                );
        }
        this.input.pointer = { ...this.pointer };
        const fire = Boolean(pad.buttons[0]?.pressed);
        this.input.joystickFire = fire;
        this.input.leftPressed ||= fire && !this.gamepadPressed;
        this.input.leftHeld = fire;
        this.gamepadPressed = fire;
    }

    render() {
        if (this.transition)
            this.presenter.present(
                this.transition.game ? this.drawGameplay() : this.transition.surface,
                this.transition.palette,
            );
        else if (this.screen === "game") {
            this.presenter.present(this.drawGameplay(), this.fade.colors);
        } else if (this.scene)
            this.presenter.present(this.scene.draw(this.input), this.scene.palette);
    }

    drawGameplay() {
        return this.gameGraphics.draw(this.simulation, {
            command: this.gameInput.command,
            pointer: this.input.pointer,
            fanFrame: this.gameInput.command === 10 ? this.gameInput.pump.frame : null,
        });
    }

    frame(now) {
        if (this.disposed) return;
        try {
            if (!document.hidden) {
                this.clock.advance(now, () => this.tick());
                this.render();
            }
        } catch (error) {
            this.fail(error);
            return;
        }
        this.frameId = requestAnimationFrame(this.frame);
    }

    fail(error) {
        if (this.disposed) return;
        this.destroy();
        if (this.onError) this.onError(error);
        else console.error("Unable to run Tribes:", error);
    }

    destroy() {
        if (this.disposed) return;
        this.disposed = true;
        this.cancelPointers();
        this.loadId++;
        if (this.frameId !== undefined) cancelAnimationFrame(this.frameId);
        for (const remove of this.listeners.splice(0)) remove();
        this.resources.destroy();
        this.audio.destroy();
        this.canvas.style.cursor = "default";
    }
}
