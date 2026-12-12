import { pictureFrame } from "../graphics/frontend.mjs";
import { ChroniclesFrontendFade, FrontendFadeDirection as Fade } from "./palettes.mjs";

export const StartupPhase = Object.freeze({
    FADE_IN: "fade-in",
    LOGO: "logo",
    FADE_OUT: "fade-out",
    MOVIE: "movie",
    COMPLETE: "complete",
});

/** Original a910 logos. Any interruption in a logo wait also suppresses the subsequent intro. */
export function chroniclesStartupSequence({ svgaMap = false, svgaAvailable = true } = {}) {
    const prefix = svgaMap && svgaAvailable ? "s" : "";
    return [
        { picture: `${prefix}psy`, ticks: 28 },
        { picture: `${prefix}dma`, ticks: 35 },
        { picture: `${prefix}logo`, ticks: 35 },
    ];
}

/** Startup presentation with separate BIOS waits, palette passes and original FLI timing. */
export class ChroniclesStartup {
    constructor(resources, { onMusic = null, onComplete = null } = {}) {
        Object.assign(this, { resources, onMusic, onComplete });
        this.destroyed = false;
        this.ticket = 0;
        this.biosTime = this.elapsed = 0;
        this.phase = this.current = this.frame = null;
        this.pending = null;
    }

    start(options) {
        this.scenes = chroniclesStartupSequence(options);
        this.skipIntro = false;
        return this.advance();
    }

    advance() {
        const ticket = ++this.ticket;
        const current = this.scenes.shift() ?? null;
        const pending = (async () => {
            const scene = current
                ? await this.resources.loadPicture(current.picture)
                : this.skipIntro
                  ? null
                  : await this.resources.loadMovie("intro");
            if (this.destroyed || ticket !== this.ticket) return;
            this.current = current;
            this.elapsed = 0;
            if (current) {
                this.frame = pictureFrame(scene);
                this.fade = new ChroniclesFrontendFade(this.frame.palette, Fade.IN);
                this.phase = StartupPhase.FADE_IN;
            } else if (scene) {
                this.movie = scene;
                this.frame = scene.next();
                this.phase = StartupPhase.MOVIE;
                this.onMusic?.(110);
            } else await this.complete();
        })().finally(() => {
            if (this.pending === pending) this.pending = null;
        });
        this.pending = pending;
        return pending;
    }

    complete() {
        this.phase = StartupPhase.COMPLETE;
        return this.onComplete?.();
    }

    fadeOut() {
        this.fade = new ChroniclesFrontendFade(this.frame.palette, Fade.OUT);
        this.phase = StartupPhase.FADE_OUT;
    }

    /** Fades are blocking in DOS; fresh input is admitted only by the wait or FLI player. */
    skip() {
        if (this.pending || this.destroyed) return;
        if (this.phase === StartupPhase.LOGO) {
            this.scenes.length = 0;
            this.skipIntro = true;
            this.fadeOut();
        } else if (this.phase === StartupPhase.MOVIE) return this.complete();
    }

    step({ biosTicks = 0, milliseconds = 0 } = {}) {
        if (this.pending || this.destroyed || this.phase === StartupPhase.COMPLETE) return;
        if (![biosTicks, milliseconds].every((value) => Number.isFinite(value) && value >= 0))
            throw new RangeError("Invalid Chronicles startup time");
        this.biosTime += biosTicks;
        if (this.phase === StartupPhase.FADE_IN && this.fade.step()) {
            this.phase = StartupPhase.LOGO;
            this.deadline = Math.floor(this.biosTime) + this.current.ticks;
        } else if (this.phase === StartupPhase.LOGO && this.biosTime >= this.deadline)
            this.fadeOut();
        else if (this.phase === StartupPhase.FADE_OUT && this.fade.step()) this.advance();
        else if (this.phase === StartupPhase.MOVIE) {
            this.elapsed += milliseconds;
            while (this.elapsed >= this.movie.frameDuration) {
                this.elapsed -= this.movie.frameDuration;
                const next = this.movie.next();
                if (!next) {
                    this.complete();
                    break;
                }
                this.frame = next;
            }
        }
    }

    render() {
        if (!this.frame) return null;
        return this.phase === StartupPhase.FADE_IN || this.phase === StartupPhase.FADE_OUT
            ? { ...this.frame, palette: this.fade.colors, paletteBits: 6 }
            : this.frame;
    }

    destroy() {
        this.destroyed = true;
        this.ticket++;
        this.frame = this.movie = null;
    }
}
