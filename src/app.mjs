import { GAMES } from "./catalog.mjs";
import { loadEngine } from "./engines/index.mjs";
import { GameSelector } from "./launcher/game-selector.mjs";

/** Own the browser presentation and one running game at a time. */
export class LemmingsApp {
    constructor(
        canvas,
        {
            launcher,
            loading,
            controls,
            effect = null,
            games = GAMES,
            engineLoader = loadEngine,
            navigation = null,
            edgeScroll = false,
            musicVolume = 0.5,
            effectsVolume = 1.0,
        } = {},
    ) {
        if (
            ![musicVolume, effectsVolume].every(
                (volume) => Number.isFinite(volume) && volume >= 0 && volume <= 1,
            )
        )
            throw new RangeError("Audio volumes must be between 0 and 1");
        this.canvas = canvas;
        this.softwareCanvas = canvas;
        this.launcherRoot = launcher;
        this.loading = loading;
        this.controls = controls;
        this.effect = effect;
        this.games = games;
        this.engineLoader = engineLoader;
        this.navigation = navigation;
        this.gameOptions = { edgeScroll, musicVolume, effectsVolume };
        this.currentGame = null;
        this.loadId = 0;
        this.disposed = false;
        this.onReturn = () => this.exitToLauncher();
    }
    async start(initialGame = null) {
        this.gameControls = this.controls.querySelector("#game-options");
        this.launcherControls = this.controls.querySelector("#launcher-options");
        this.returnButton = this.controls.querySelector("[name=gameSelection]");
        this.returnButton.addEventListener("click", this.onReturn);
        this.navigation?.start((id) => (id ? this.launch(id) : this.returnToLauncher()));
        if (initialGame && this.games.some((game) => game.id === initialGame && game.supported))
            await this.launch(initialGame);
        else this.returnToLauncher();
    }
    async launch(id) {
        if (this.disposed) return false;
        const entry = this.games.find((game) => game.id === id);
        if (!entry?.supported) return false;
        this.stopGame();
        const ticket = this.loadId;
        this.selectedId = id;
        this.launcher?.hide();
        this.loading.textContent = `Loading ${entry.title}…`;
        this.loading.hidden = false;
        this.launcherRoot.ownerDocument.title = `${entry.title} — JS Lemmings`;
        this.gameControls.hidden = false;
        this.launcherControls.hidden = true;
        try {
            // Canvas context types are permanent. Keep the 2D context for the DOS engines.
            const webgl = entry.graphics === "webgl2";
            if (webgl) {
                this.webglCanvas ??= this.createWebGLCanvas();
                this.canvas = this.webglCanvas;
            }
            this.display?.setCanvas(this.canvas, entry);
            const [definition, Engine] = await Promise.all([
                entry.load(),
                this.engineLoader(entry.engine),
            ]);
            if (ticket !== this.loadId) return false;
            const game = new Engine(this.canvas, {
                ...this.gameOptions,
                musicVolume: definition.audio?.musicVolume ?? this.gameOptions.musicVolume,
                effectsVolume: definition.audio?.effectsVolume ?? this.gameOptions.effectsVolume,
                definition,
                effect: webgl ? null : this.effect,
                onExit: () => {
                    if (ticket === this.loadId) this.exitToLauncher();
                },
                onError: (error) => {
                    if (ticket === this.loadId) this.fail(error);
                },
            });
            this.currentGame = game;
            await game.start();
            if (ticket !== this.loadId) return false;
            if (game.setEnhancedGraphics) this.display?.setGraphicsControl(game);
            this.loading.hidden = true;
            this.canvas.hidden = false;
            this.canvas.setAttribute("aria-label", entry.title);
            this.effect?.setSuspended(webgl);
            this.display?.resize();
            this.canvas.focus();
            return true;
        } catch (error) {
            if (ticket === this.loadId) this.fail(error);
            return false;
        }
    }
    createWebGLCanvas() {
        const canvas = this.canvas.ownerDocument.createElement("canvas");
        canvas.tabIndex = 0;
        canvas.className = "webgl-output";
        canvas.hidden = true;
        this.canvas.parentElement.append(canvas);
        return canvas;
    }
    stopGame() {
        this.loadId++;
        this.currentGame?.destroy();
        this.currentGame = null;
        this.canvas.hidden = true;
        this.canvas.style.cursor = "default";
        this.canvas = this.softwareCanvas;
        this.effect?.setSuspended(true);
        this.display?.setOpen(false);
    }
    returnToLauncher() {
        this.stopGame();
        this.display?.setCanvas(this.canvas);
        this.loading.hidden = true;
        this.gameControls.hidden = true;
        this.launcherControls.hidden = false;
        this.launcher ??= new GameSelector(
            this.launcherRoot,
            this.games,
            (id) => (this.navigation ? this.navigation.open(id) : this.launch(id)),
            this.navigation ? (id) => this.navigation.url(id) : null,
        );
        this.launcher.show(this.selectedId);
        this.selectedId = null;
        this.launcherRoot.ownerDocument.title = "JS Lemmings";
    }
    exitToLauncher() {
        if (this.navigation) this.navigation.open();
        else this.returnToLauncher();
    }
    refreshPointer() {
        const game = this.currentGame;
        if (!game) return;
        const position = game.updateBrowserCursor?.();
        if (position) Object.assign(game.pointer, position);
    }
    fail(error) {
        console.error("Unable to run the game:", error);
        this.exitToLauncher();
    }
    destroy() {
        if (this.disposed) return;
        this.disposed = true;
        this.loading.hidden = true;
        this.loadId++;
        this.currentGame?.destroy();
        this.currentGame = null;
        this.navigation?.destroy();
        this.returnButton?.removeEventListener("click", this.onReturn);
        this.launcher?.destroy();
        this.display?.destroy();
        this.webglCanvas?.remove();
        this.effect?.destroy();
    }
}
