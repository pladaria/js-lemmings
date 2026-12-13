import { FixedClock } from "../../platform/clock.mjs";
import { ChroniclesResources } from "./assets/resources.mjs";
import { ChroniclesProgress, ChroniclesPreferences } from "./progress.mjs";
import { ChroniclesCanvas } from "./graphics/canvas.mjs";
import { ChroniclesFrontend } from "./frontend/controller.mjs";
import { ChroniclesStartup } from "./frontend/startup.mjs";
import { ChroniclesFrontendState } from "./frontend/states.mjs";
import { ChroniclesResultFlow } from "./frontend/result-flow.mjs";
import { CHRONICLES_BADGE_BLINK_RETRACES } from "./graphics/status-badge.mjs";
import { ChroniclesLevelSession } from "./level-session.mjs";
import { ChroniclesReplayStore } from "./replay/storage.mjs";
import {
    FIRST_DEMONSTRATION_LEVEL,
    LAST_DEMONSTRATION_LEVEL,
    ATTRACT_TIMEOUT_SECONDS,
} from "./replay/constants.mjs";
import { ChroniclesTutorial } from "./replay/tutorial.mjs";
import { ChroniclesAudio } from "./audio.mjs";
import { chroniclesLevelMusic } from "./audio/music.mjs";
import { ReplayDialog } from "./frontend/replay-dialog.mjs";
import { ChroniclesBrowserInput } from "./input/browser.mjs";
import {
    CHRONICLES_GAME_RETRACE_HZ,
    CHRONICLES_MENU_RETRACE_HZ,
    CHRONICLES_BIOS_HZ,
    CHRONICLES_NORMAL_RETRACES,
    CHRONICLES_FAST_RETRACES,
} from "./timing.mjs";

export const ChroniclesScreen = Object.freeze({
    STARTUP: "startup",
    MENU: "menu",
    LEVEL: "level",
    RESULTS: "results",
});

/** Browser lifetime and screen routing; physics, indexed drawing and menu rules remain separate. */
export class ChroniclesGame {
    constructor(
        canvas,
        {
            definition,
            effect = null,
            onExit = null,
            onError = null,
            storage,
            fetch: fetchResource,
            audio,
            startup = true,
            wallTime = () => Date.now(),
            requestFrame = globalThis.requestAnimationFrame?.bind(globalThis),
            cancelFrame = globalThis.cancelAnimationFrame?.bind(globalThis),
        } = {},
    ) {
        Object.assign(this, {
            canvas,
            definition,
            effect,
            onExit,
            onError,
            audio,
            wallTime,
            requestFrame,
            cancelFrame,
        });
        this.audio = audio === undefined ? new ChroniclesAudio(definition.audio) : audio;
        this.resources = new ChroniclesResources(definition, { fetch: fetchResource });
        this.progress = new ChroniclesProgress({ storage, ...definition.progress });
        this.preferences = new ChroniclesPreferences({ storage, ...definition.preferences });
        this.replays = new ChroniclesReplayStore({ storage, ...definition.replays });
        this.startupEnabled = startup;
        this.nextDemonstration = FIRST_DEMONSTRATION_LEVEL;
        this.inputHistory = { preserveFacing: false };
        this.statusAnimation = { remainingRetraces: CHRONICLES_BADGE_BLINK_RETRACES };
        this.presenter = new ChroniclesCanvas(canvas, effect);
        this.screen = ChroniclesScreen.MENU;
        this.session = null;
        this.pointer = { x: 0, y: 0 };
        this.pointerClient = null;
        this.loading = true;
        this.destroyed = false;
        this.loadId = 0;
        this.listeners = [];
        this.clock = new FixedClock(CHRONICLES_MENU_RETRACE_HZ);
        this.frame = this.frame.bind(this);
    }

    async start() {
        const [common] = await Promise.all([
            this.resources.loadCommon(),
            this.audio?.load?.(this.resources.repository),
        ]);
        this.common = common;
        if (this.destroyed) return;
        this.frontend = new ChroniclesFrontend(
            this.resources,
            this.definition.frontend,
            this.progress,
            this.preferences,
            {
                onLevel: (selection) =>
                    selection.replay
                        ? this.startStoredReplay(selection)
                        : this.startLevel(selection),
                onTutorial: (selection) => this.startLevel({ ...selection, practice: true }),
                onExit: () => this.onExit?.(),
                onAudioPreview: (preferences) => this.audio?.configure(preferences),
                onReplaySave: ({ tribe }) => this.saveReplay(tribe),
                hasReplay: (tribe, level) =>
                    this.replays.has(this.replayScope((tribe - 1) * 100 + level)),
            },
        );
        this.results = new ChroniclesResultFlow(this.resources, this.common, {
            onMusic: (id) => this.audio?.music(id),
            onBuffering: (waiting) => this.audio?.setBuffering?.(waiting),
            onComplete: (result) => this.finishResult(result),
        });
        await this.frontend.start();
        if (this.destroyed) return;
        this.browserInput = new ChroniclesBrowserInput(this.canvas, {
            getSession: () => this.activeSession,
            effect: this.effect,
            unlockAudio: () => this.audio?.unlock(),
        });
        this.installInput();
        this.audio?.configure(this.preferences.value);
        if (this.startupEnabled) {
            this.startup = new ChroniclesStartup(this.resources, {
                onMusic: (id) => this.audio?.music(id),
                onBuffering: (waiting) => this.audio?.setBuffering?.(waiting),
                onComplete: () => this.completeStartup(),
            });
            await this.startup.start({ svgaMap: this.preferences.value.svgaMap });
            if (this.destroyed) return;
            this.setScreen(ChroniclesScreen.STARTUP);
        } else this.audio?.music(9);
        this.loading = false;
        this.updateBrowserCursor();
        // Direct links can have autoplay permission without a prior gesture on this page.
        this.audio?.unlock();
        this.render();
        this.frameId = this.requestFrame?.(this.frame);
    }

    completeStartup() {
        this.audio?.stopMusic();
        this.startup?.destroy();
        this.startup = null;
        this.setScreen(ChroniclesScreen.MENU);
        this.audio?.music(9);
    }

    get activeSession() {
        return !this.loading && this.screen === ChroniclesScreen.LEVEL ? this.session : null;
    }

    listen(target, event, callback, options) {
        if (!target) return;
        target.addEventListener(event, callback, options);
        this.listeners.push(() => target.removeEventListener(event, callback, options));
    }

    menuPoint() {
        if (!this.pointerClient) return null;
        const bounds = this.canvas.getBoundingClientRect();
        if (!bounds.width || !bounds.height) return null;
        const x = (this.pointerClient.clientX - bounds.left) / bounds.width,
            y = (this.pointerClient.clientY - bounds.top) / bounds.height;
        const point = this.effect?.sourcePoint(x, y) ?? { x, y };
        return point.x >= 0 && point.x < 1 && point.y >= 0 && point.y < 1
            ? {
                  x: Math.floor(point.x * this.canvas.width),
                  y: Math.floor(point.y * this.canvas.height),
              }
            : null;
    }

    updateBrowserCursor() {
        if (this.activeSession) return this.browserInput.move(this.browserInput.pointerClient);
        const point = this.menuPoint();
        this.frontend?.move(point);
        this.canvas.style.cursor = point && !this.loading ? "none" : "default";
        return point;
    }

    unlockPresentationAudio(event) {
        const enableSound =
            this.screen === ChroniclesScreen.STARTUP &&
            this.preferences.value.music &&
            this.audio?.needsGesture &&
            event.code !== "Escape";
        this.audio?.unlock();
        // A gesture that starts the soundtrack must not also dismiss the intro.
        return enableSound;
    }

    installInput() {
        const move = (event) => {
            this.pointerClient = event ? { clientX: event.clientX, clientY: event.clientY } : null;
            const point = this.updateBrowserCursor();
            if (point) Object.assign(this.pointer, point);
        };
        this.listen(this.canvas, "pointerenter", move);
        this.listen(this.canvas, "pointermove", move);
        this.listen(this.canvas, "pointerleave", () => move(null));
        this.listen(this.canvas, "pointerdown", (event) => {
            if (this.activeSession || this.loading) return;
            event.preventDefault();
            this.canvas.focus();
            if (this.unlockPresentationAudio(event)) return;
            move(event);
            if (this.screen === ChroniclesScreen.STARTUP) this.observe(this.startup.skip());
            else if (this.screen === ChroniclesScreen.RESULTS)
                this.observe(this.results.continue());
            else if (
                event.button === 0 ||
                event.pointerType === "touch" ||
                (event.button === 2 && this.frontend.state === ChroniclesFrontendState.TRIBE)
            ) {
                this.frontend.press(event.button);
                this.menuPointer = event.pointerId;
                this.canvas.setPointerCapture(event.pointerId);
            }
        });
        const release = (event) => {
            // Touch can grant user activation on release instead of pointerdown.
            if (event.type === "pointerup" && this.audio?.needsGesture) this.audio.unlock();
            if (event.pointerId !== this.menuPointer) return;
            this.releaseMenuPointer();
        };
        for (const event of ["pointerup", "pointercancel", "lostpointercapture"])
            this.listen(this.canvas, event, release);
        this.listen(this.canvas, "keydown", (event) => {
            if (this.activeSession || this.loading) return;
            event.preventDefault();
            if (this.screen === ChroniclesScreen.STARTUP && event.repeat) return;
            if (this.unlockPresentationAudio(event)) return;
            if (this.screen === ChroniclesScreen.STARTUP) this.observe(this.startup.skip());
            else if (this.screen === ChroniclesScreen.RESULTS)
                this.observe(this.results.continue());
            else this.frontend.key(event);
        });
        this.listen(this.canvas, "contextmenu", (event) => event.preventDefault());
        const view = this.canvas.ownerDocument?.defaultView;
        this.listen(view, "resize", () => this.updateBrowserCursor());
        this.listen(view, "blur", () => this.releaseMenuPointer());
        this.listen(this.canvas.ownerDocument, "visibilitychange", () => {
            this.clock.reset();
            this.audio?.visibility?.(Boolean(this.canvas.ownerDocument.hidden));
        });
    }

    releaseMenuPointer() {
        this.frontend?.release();
        const id = this.menuPointer;
        this.menuPointer = null;
        if (id != null && this.canvas.hasPointerCapture(id)) this.canvas.releasePointerCapture(id);
    }

    observe(promise) {
        if (!promise || promise === this.observed) return;
        this.observed = promise;
        promise.catch((error) => {
            if (!this.destroyed || error.name !== "AbortError") this.fail(error);
        });
    }

    setScreen(screen) {
        this.screen = screen;
        this.clock = new FixedClock(
            screen === ChroniclesScreen.LEVEL
                ? CHRONICLES_GAME_RETRACE_HZ
                : CHRONICLES_MENU_RETRACE_HZ,
        );
        this.updateBrowserCursor();
    }

    async startLevel(selection, { replay = null, tutorial = null } = {}) {
        const ticket = ++this.loadId;
        this.browserInput?.cancel();
        this.releaseMenuPointer();
        this.loading = true;
        const level = await this.resources.loadLevel(selection.id),
            banks = await this.resources.loadSpriteBanks(level);
        if (this.destroyed || ticket !== this.loadId) return;
        this.selection = { ...selection };
        this.session = new ChroniclesLevelSession(level, this.common, banks, {
            population: selection.population,
            learner: Boolean(selection.learner),
            adults: Boolean(selection.adults),
            attract: Boolean(selection.attract),
            replay,
            tutorial,
            inputHistory: this.inputHistory,
            statusAnimation: this.statusAnimation,
        });
        if (selection.practice || selection.attract) this.lastRecording = null;
        this.remainingRetraces = CHRONICLES_NORMAL_RETRACES;
        this.loading = false;
        this.setScreen(ChroniclesScreen.LEVEL);
        this.audio?.configure(this.preferences.value);
        this.audio?.music(chroniclesLevelMusic(level.id, level.style.id));
    }

    replayScope(levelId) {
        return { slot: this.progress.activeSlot, levelId, adults: this.preferences.value.adults };
    }

    captureRecording() {
        if (!this.session || this.selection.practice || this.selection.attract) return;
        this.lastRecording = { ...this.selection, recording: this.session.replay.recording() };
    }

    saveReplay(tribe) {
        const last = this.lastRecording;
        if (this.progress.activeSlot === null || last?.tribe !== tribe) {
            this.frontend.replayDialog(ReplayDialog.UNAVAILABLE, tribe);
            return;
        }
        const scope = this.replayScope(last.id),
            save = () => this.replays.save(scope, last.recording);
        if (this.replays.has(scope))
            this.frontend.replayDialog(ReplayDialog.OVERWRITE, tribe, (accepted) => {
                if (accepted) save();
            });
        else save();
    }

    async startStoredReplay(selection) {
        const events = this.replays.read(this.replayScope(selection.id));
        if (events)
            await this.startLevel({ ...selection, learner: !selection.adults }, { replay: events });
    }

    async startDemonstration(id = null) {
        const ticket = ++this.loadId;
        this.browserInput?.cancel();
        this.loading = true;
        if (id === null) {
            if (++this.nextDemonstration > LAST_DEMONSTRATION_LEVEL)
                this.nextDemonstration = FIRST_DEMONSTRATION_LEVEL;
            id = this.nextDemonstration;
        }
        const [demonstration, font] = await Promise.all([
            this.resources.loadDemonstration(id),
            this.resources.loadTextFont(),
        ]);
        if (this.destroyed || ticket !== this.loadId) return;
        const tutorial = new ChroniclesTutorial(demonstration.messages, font);
        await this.startLevel(
            {
                id,
                population: 1,
                attract: true,
                adults: this.preferences.value.adults,
                learner: !this.preferences.value.adults,
            },
            { replay: demonstration.events, tutorial },
        );
    }

    checkAttract() {
        const scene = this.frontend.scene;
        if (this.attractScene !== scene) {
            this.attractScene = scene;
            this.titleStarted = Math.floor(this.wallTime() / 1000);
        }
        // Original 12cc compares whole-second time() values against the double 180.0.
        if (
            this.frontend.state === ChroniclesFrontendState.TITLE &&
            !this.frontend.pending &&
            !this.frontend.dialog &&
            !this.frontend.transition &&
            Math.floor(this.wallTime() / 1000) - this.titleStarted > ATTRACT_TIMEOUT_SECONDS
        )
            this.observe(this.startDemonstration());
    }

    async showMenu(request) {
        const ticket = ++this.loadId;
        this.browserInput?.cancel();
        this.releaseMenuPointer();
        this.loading = true;
        this.captureRecording();
        this.session = null;
        this.setScreen(ChroniclesScreen.MENU);
        await this.frontend.show(request);
        if (this.destroyed || ticket !== this.loadId) return;
        this.loading = false;
        this.audio?.configure(this.preferences.value);
        this.audio?.music(9);
        this.updateBrowserCursor();
    }

    async finishLevel() {
        const ticket = ++this.loadId;
        const { world, input } = this.session;
        this.captureRecording();
        this.browserInput.cancel();
        const result = {
            levelId: this.selection.id + (this.selection.replay ? 2000 : 0),
            saved: world.population.survivors,
            rescued: world.population.rescued,
            unreleased: world.population.unreleased,
            previousPopulation: input.entryPopulation,
            learner: world.learner,
            adults: this.selection.adults,
            reason: world.ending.reason,
            nuked: Boolean(world.nukeCountdown),
        };
        this.session = null;
        this.setScreen(ChroniclesScreen.RESULTS);
        this.loading = true;
        await this.results.start(result, this.progress.campaign, {
            attract: Boolean(this.selection.attract),
        });
        if (!this.destroyed && ticket === this.loadId) this.loading = false;
    }

    finishResult(result) {
        if (this.selection.practice || this.selection.attract) {
            return this.showMenu({ type: ChroniclesFrontendState.TITLE });
        }
        const { tribe, level } = this.selection;
        this.progress.recordResult(tribe, level, result.rescued, result.unreleased, {
            learner: result.learner,
            adults: result.adults,
            replay: Boolean(this.selection.replay),
        });
        return this.showMenu({ type: ChroniclesFrontendState.TRIBE, tribe });
    }

    handleRequests() {
        const { input } = this.session;
        for (const { type } of input.requests.splice(0)) {
            if (type === "exit") {
                this.observe(
                    this.showMenu(
                        this.selection.practice
                            ? { type: ChroniclesFrontendState.TITLE }
                            : { type: ChroniclesFrontendState.TRIBE, tribe: this.selection.tribe },
                    ),
                );
                return true;
            }
            if (type === "restart") {
                const events = this.session.replay.snapshot();
                const tutorial = this.session.tutorial;
                tutorial?.reset();
                this.observe(
                    this.startLevel(
                        { ...this.selection, learner: false },
                        { replay: events, tutorial },
                    ),
                );
                return true;
            }
            if (type === "end-demonstration") {
                this.observe(this.showMenu({ type: ChroniclesFrontendState.TITLE }));
                return true;
            }
            const field = type === "toggle-music" ? "music" : "effects";
            this.preferences.update({
                ...this.preferences.value,
                [field]: !this.preferences.value[field],
            });
            this.audio?.configure(this.preferences.value);
        }
        return false;
    }

    tick() {
        if (this.destroyed || this.loading) return;
        if (this.screen === ChroniclesScreen.STARTUP) {
            this.startup.step({
                biosTicks: CHRONICLES_BIOS_HZ / CHRONICLES_MENU_RETRACE_HZ,
                milliseconds: 1000 / CHRONICLES_MENU_RETRACE_HZ,
            });
            this.observe(this.startup?.pending);
        } else if (this.screen === ChroniclesScreen.MENU) {
            for (const id of this.frontend.step()) this.audio?.effect(id);
            this.audio?.update?.();
            this.observe(this.frontend.pending);
            this.checkAttract();
        } else if (this.screen === ChroniclesScreen.RESULTS) {
            this.results.step({
                biosTicks: CHRONICLES_BIOS_HZ / CHRONICLES_MENU_RETRACE_HZ,
                milliseconds: 1000 / CHRONICLES_MENU_RETRACE_HZ,
            });
            this.observe(this.results.pending);
        } else {
            this.session.retrace();
            if (--this.remainingRetraces > 0) return;
            for (const event of this.session.step()) {
                if (event.type === "sound") this.audio?.effect(event.id);
                else if (event.type === "stop-music") this.audio?.stopMusic();
            }
            this.audio?.update?.();
            if (this.handleRequests()) return;
            if (this.session.world.finished) {
                this.observe(this.finishLevel());
                return;
            }
            this.remainingRetraces = this.session.input.fastForward
                ? CHRONICLES_FAST_RETRACES
                : CHRONICLES_NORMAL_RETRACES;
        }
    }

    render() {
        const frame =
            this.screen === ChroniclesScreen.STARTUP
                ? this.startup?.render()
                : this.screen === ChroniclesScreen.LEVEL
                  ? this.session?.render()
                  : this.screen === ChroniclesScreen.RESULTS
                    ? this.results?.render()
                    : this.frontend?.render();
        if (frame) {
            const resized =
                this.canvas.width !== frame.width || this.canvas.height !== frame.height;
            this.presenter.present(frame);
            if (resized && this.screen === ChroniclesScreen.MENU) this.updateBrowserCursor();
        }
    }

    frame(now) {
        if (this.destroyed) return;
        try {
            if (!this.canvas.ownerDocument?.hidden) {
                this.clock.advance(now, () => this.tick());
                this.render();
            }
        } catch (error) {
            this.fail(error);
            return;
        }
        if (!this.destroyed) this.frameId = this.requestFrame?.(this.frame);
    }

    fail(error) {
        if (this.destroyed) return;
        this.destroy();
        if (this.onError) this.onError(error);
        else console.error("Unable to run Chronicles:", error);
    }

    destroy() {
        if (this.destroyed) return;
        this.destroyed = true;
        this.loadId++;
        if (this.frameId !== undefined) this.cancelFrame?.(this.frameId);
        for (const remove of this.listeners.splice(0)) remove();
        this.browserInput?.destroy();
        this.releaseMenuPointer();
        this.startup?.destroy();
        this.frontend?.destroy();
        this.results?.destroy();
        this.resources.destroy();
        this.audio?.destroy();
        this.canvas.style.cursor = "default";
    }
}
