import { readArchive } from "./assets/archive.mjs";
import { loadLevel } from "./assets/levels.mjs";
import { AssetRepository } from "./assets/repository.mjs";
import tables from "./assets/tables.generated.mjs";
import { decodeCode, encodeCode } from "./engine/codes.mjs";
import { RULES } from "./engine/rules.mjs";
import { GameSession } from "./engine/session.mjs";
import { Renderer } from "./graphics/renderer.mjs";
import { AdlibAudio } from "./platform/audio.mjs";
import { FixedClock } from "./platform/clock.mjs";
import { ProgressStore } from "./platform/storage.mjs";

export class LemmingsApp {
    constructor(canvas, status) {
        this.canvas = canvas;
        this.status = status;
        this.repository = new AssetRepository();
        this.audio = new AdlibAudio({
            onError: (error) => {
                this.status.textContent = `Audio unavailable: ${error.message}`;
            },
        });
        this.progress = new ProgressStore();
        this.levelIndex = this.progress.value.level;
        this.rating = Math.floor(this.levelIndex / 30);
        this.audio.mode = this.progress.value.audio;
        this.screen = "loading";
        this.clock = new FixedClock(RULES.ticksPerSecond);
        this.pointer = { x: -100, y: -100, walkersOnly: false, direction: 0 };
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
        this.main = readArchive(main);
        this.renderer = new Renderer(this.canvas, this.main);
        this.listen(this.canvas, "pointermove", (event) => this.movePointer(event));
        this.listen(this.canvas, "pointerdown", (event) => {
            this.audio.unlock();
            event.preventDefault();
            this.canvas.focus();
            this.movePointer(event);
            this.click(event.button);
        });
        this.listen(this.canvas, "contextmenu", (event) => event.preventDefault());
        this.listen(
            this.canvas,
            "wheel",
            (event) => {
                if (this.screen !== "game" || event.ctrlKey || event.deltaY === 0) return;
                event.preventDefault();
                this.game.view += Math.sign(event.deltaY) * 32;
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
            this.held.clear();
            this.pointer.walkersOnly = false;
            this.pointer.direction = 0;
        });
        this.listen(document, "visibilitychange", () => {
            this.clock.reset();
            this.audio.pause(document.hidden);
        });
        this.setScreen("menu");
        this.frameId = requestAnimationFrame(this.frame);
    }
    setScreen(screen) {
        if (screen === "game" && this.screen !== "game") {
            const special = this.game.level.special;
            let musicIndex = 0;
            if (!special && this.progress.value.advanceMusic) {
                this.progress.value.musicIndex = (this.progress.value.musicIndex + 1) % 17;
                musicIndex = this.progress.value.musicIndex;
            }
            this.progress.value.advanceMusic = false;
            this.progress.save();
            this.audio.playMusic(
                special ? tables.specialMusic[special - 1] : tables.musicOrder[musicIndex],
            );
        } else if (screen !== "game") this.audio.stop();
        this.screen = screen;
        this.canvas.style.cursor = screen === "game" ? "none" : "default";
        this.clock.reset();
        this.status.textContent = "";
        if (screen === "game" && (this.pointer.x < 0 || this.pointer.y < 0)) {
            this.pointer.x = 160;
            this.pointer.y = 100;
        }
    }
    fail(error) {
        console.error(error);
        this.setScreen("error");
        this.status.textContent = `Unable to load the game: ${error.message}`;
    }
    movePointer(event) {
        const r = this.canvas.getBoundingClientRect();
        this.pointer.x = Math.floor(((event.clientX - r.left) * this.canvas.width) / r.width);
        this.pointer.y = Math.floor(((event.clientY - r.top) * this.canvas.height) / r.height);
        this.pointer.walkersOnly = event.shiftKey;
    }
    async preview(index = this.levelIndex) {
        const ticket = ++this.loadingId;
        this.setScreen("loading");
        this.status.textContent = "Loading level...";
        try {
            const level = await loadLevel(this.repository, index),
                game = await GameSession.create(this.repository, level, this.main, this.audio);
            if (ticket !== this.loadingId) return;
            this.game = game;
            this.levelIndex = index;
            this.rating = Math.floor(index / 30);
            this.progress.select(index);
            this.setScreen("preview");
        } catch (error) {
            if (ticket === this.loadingId) this.fail(error);
        }
    }
    changeRating(delta) {
        this.rating = Math.max(0, Math.min(3, this.rating + delta));
        this.levelIndex = this.rating * 30;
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
        this.codeResult = decodeCode(this.code);
        this.codeError = !this.codeResult;
        if (this.codeResult) {
            this.levelIndex = this.codeResult.level;
            this.rating = Math.floor(this.levelIndex / 30);
            this.progress.value.variant = this.codeResult.variant;
            this.progress.select(this.levelIndex);
        }
    }
    next() {
        if (this.game.passed && this.game.level.index === 119) {
            this.setScreen("congratulations");
            return;
        }
        this.preview(this.game.passed ? this.game.level.index + 1 : this.game.level.index);
    }
    click(button) {
        const { x, y } = this.pointer;
        if (this.screen === "menu") {
            if (y >= 120 && y < 181) {
                if (x >= 68 && x < 188) this.preview();
                else if (x >= 196 && x < 316) {
                    this.code = "";
                    this.codeError = false;
                    this.codeResult = null;
                    this.setScreen("code");
                } else if (x >= 324 && x < 444) this.toggleAudio();
                else if (x >= 452 && x < 572)
                    this.changeRating(button === 2 ? -1 : this.rating === 3 ? -3 : 1);
            } else if (y >= 197 && y < 258) {
                if (x >= 196 && x < 316) this.setScreen("quit");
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
                } else if (x >= 208) this.game.view = (x - 218) * 16;
            }
        }
    }
    onKey(event) {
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
                "Tab",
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
            else if (key === "Escape") this.setScreen("quit");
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
            this.rating = Math.floor(this.levelIndex / 30);
        }
        this.nextCode =
            this.game.level.index < 119
                ? encodeCode(
                      this.game.level.index + 1,
                      this.game.percent,
                      this.progress.value.variant,
                  )
                : "";
        this.setScreen("results");
    }
    tick() {
        if (this.screen !== "game") return;
        if (this.inputMode === "Keyboard") {
            if (this.held.has("ArrowLeft")) this.pointer.x = Math.max(0, this.pointer.x - 3);
            if (this.held.has("ArrowRight")) this.pointer.x = Math.min(319, this.pointer.x + 3);
            if (this.held.has("ArrowUp")) this.pointer.y = Math.max(0, this.pointer.y - 3);
            if (this.held.has("ArrowDown")) this.pointer.y = Math.min(199, this.pointer.y + 3);
        }
        if (this.inputMode === "Joystick") this.pollGamepad();
        if (this.pointer.y < 160 && this.pointer.y >= 0) {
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
    frame(now) {
        try {
            if (!document.hidden) {
                this.clock.advance(now, () => this.tick());
                if (this.screen === "menu") this.renderer.menu(this, now);
                else if (this.screen === "preview") this.renderer.preview(this.game);
                else if (this.screen === "game") this.renderer.game(this.game, this.pointer);
                else if (this.screen === "results") this.renderer.results(this.game, this.nextCode);
                else if (this.screen === "code") this.renderer.code(this, now);
                else if (this.screen === "input") this.renderer.input(this);
                else if (this.screen === "congratulations") this.renderer.congratulations();
                else if (this.screen === "quit") {
                    this.renderer.begin(640, 350);
                    this.renderer.text("Thanks for playing Lemmings", 320, 160, { center: true });
                    this.renderer.present();
                }
            }
        } catch (error) {
            this.fail(error);
            return;
        }
        this.frameId = requestAnimationFrame(this.frame);
    }
    destroy() {
        cancelAnimationFrame(this.frameId);
        for (const remove of this.listeners) remove();
        this.audio.destroy();
    }
}
