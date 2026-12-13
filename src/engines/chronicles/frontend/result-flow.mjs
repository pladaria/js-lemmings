import { ChroniclesFrontendFade, FrontendFadeDirection as Fade } from "./palettes.mjs";
import { LEVELS_PER_TRIBE, TRIBE_COMPLETION_POPULATION } from "../campaign.mjs";
import { LevelEndReason } from "../ending.mjs";
import { createChroniclesResultScreen, createChroniclesTribeCompletionScreen } from "./results.mjs";

export const ResultScene = Object.freeze({
    RESULT: "result",
    TRIBE_COMPLETION: "tribe-completion",
    MOVIE: "movie",
});
const RESULT_BIOS_TICKS = 108;
const completionMovies = Object.freeze([
    { name: "c-lev15", music: 104 },
    { name: "sha-walk", music: 106 },
    { name: "e-lev10", music: 107 },
]);

/** Overlay 1:0ee5/0dcd/0c77/0d22, before the next frontend updates campaign records. */
export function chroniclesResultSequence(
    { levelId, saved, nuked = false, reason = LevelEndReason.NONE },
    campaign,
    { enabled = true, attract = false, cdMusic = true } = {},
) {
    if (!enabled || attract || levelId === 990 || (!reason && !nuked)) return [];
    if (!Number.isInteger(saved) || saved < 0 || saved > 255)
        throw new RangeError("Invalid Chronicles result population");
    if (levelId > 2000) levelId -= 2000;
    const tribe = Math.floor(levelId / 100) + 1,
        level = levelId % 100;
    campaign.level(tribe, level);
    const scenes = [
        {
            type: ResultScene.RESULT,
            ticks: RESULT_BIOS_TICKS,
            music: cdMusic ? 109 : 9,
            palette: saved ? 13 : 14,
        },
    ];
    if (!saved || level !== LEVELS_PER_TRIBE) return scenes;
    scenes.push({ type: ResultScene.TRIBE_COMPLETION, palette: 15 });
    if (saved < TRIBE_COMPLETION_POPULATION) return scenes;
    scenes.push({ type: ResultScene.MOVIE, ...completionMovies[tribe - 1] });
    if (campaign.tribes.every(({ id }) => id === tribe || campaign.tribeComplete(id)))
        scenes.push({ type: ResultScene.MOVIE, name: "the-end", music: 103 });
    return scenes;
}

/** Native presentation state; the host supplies BIOS ticks and elapsed movie time separately. */
export class ChroniclesResultFlow {
    constructor(resources, common, { onMusic = null, onComplete = null, onBuffering = null } = {}) {
        Object.assign(this, { resources, common, onMusic, onComplete, onBuffering });
        this.destroyed = false;
        this.ticket = 0;
        this.pending = null;
        this.current = this.scene = this.frame = null;
        this.scenes = [];
        this.finished = false;
    }

    start(result, campaign, options) {
        if (this.destroyed) return Promise.resolve();
        this.result = { ...result };
        this.scenes = chroniclesResultSequence(result, campaign, options);
        this.finished = false;
        this.current = this.scene = this.frame = this.fade = this.holdFrame = null;
        return this.advance();
    }

    advance() {
        const ticket = ++this.ticket;
        if (this.current?.type === ResultScene.MOVIE) this.holdFrame = this.frame;
        this.movie?.cancel();
        this.movie = null;
        const current = this.scenes.shift() ?? null;
        // Clear input eligibility immediately: a second click cannot skip the following screen.
        this.current = null;
        const pending = this.load(current)
            .then(async ({ scene = null, frame = null } = {}) => {
                if (this.destroyed || ticket !== this.ticket) return;
                if (current?.type === ResultScene.MOVIE && !scene) return this.advance();
                this.current = current;
                this.scene = scene;
                this.frame = frame;
                this.elapsed = 0;
                this.holdFrame = null;
                if (current && current.type !== ResultScene.MOVIE) this.beginFade(Fade.IN);
                else if (current?.music !== undefined) this.onMusic?.(current.music);
                if (!current) {
                    this.finished = true;
                    await this.onComplete?.(this.result);
                }
            })
            .finally(() => {
                if (this.pending === pending) this.pending = null;
            });
        this.pending = pending;
        return pending;
    }

    beginFade(direction) {
        this.fadeFrame = this.scene.render();
        this.fadeDirection = direction;
        this.fade = new ChroniclesFrontendFade(this.fadeFrame.palette, direction);
    }

    leave() {
        if (this.current.type === ResultScene.MOVIE) return this.advance();
        this.beginFade(Fade.OUT);
    }

    async load(current) {
        if (!current) return {};
        if (current.type === ResultScene.RESULT)
            return {
                scene: await createChroniclesResultScreen(this.resources, this.common, this.result),
            };
        if (current.type === ResultScene.TRIBE_COMPLETION) {
            const { screen } = await createChroniclesTribeCompletionScreen(
                this.resources,
                this.common,
                this.result,
            );
            return { scene: screen };
        }
        this.movie = this.resources.openMovie(current.name, this.onBuffering);
        const movie = await this.movie.ready;
        return movie ? { scene: movie, frame: movie.advance() } : {};
    }

    /** Result waiting uses 108 BIOS ticks; movies use their own FLI frame duration. */
    step({ biosTicks = 0, milliseconds = 0 } = {}) {
        if (this.destroyed || this.pending || !this.current) return;
        if (
            !Number.isFinite(biosTicks) ||
            biosTicks < 0 ||
            !Number.isFinite(milliseconds) ||
            milliseconds < 0
        )
            throw new RangeError("Invalid Chronicles presentation time");
        if (this.fade) {
            if (this.fade.step()) {
                if (this.fadeDirection === Fade.IN) {
                    this.fade = null;
                    if (this.current.music !== undefined) this.onMusic?.(this.current.music);
                } else {
                    this.holdFrame = this.render();
                    this.fade = null;
                    this.advance();
                }
            }
            return;
        }
        if (this.current.type === ResultScene.RESULT) {
            this.elapsed += biosTicks;
            if (this.elapsed >= this.current.ticks) this.leave();
        } else if (this.current.type === ResultScene.MOVIE) {
            const next = this.scene.advance(milliseconds);
            if (next) this.frame = next;
            else this.advance();
        }
    }

    continue() {
        if (this.destroyed || this.fade) return;
        if (this.movie && this.pending) return this.advance();
        if (this.pending || !this.current) return;
        // Original 1507/14b3 and the FLI player all accept fresh keyboard or mouse input.
        return this.leave();
    }

    render() {
        if (this.destroyed) return null;
        if (this.fade) return { ...this.fadeFrame, palette: this.fade.colors, paletteBits: 6 };
        if (this.holdFrame) return this.holdFrame;
        return this.current?.type === ResultScene.MOVIE
            ? this.frame
            : (this.scene?.render() ?? null);
    }

    destroy() {
        this.destroyed = true;
        this.movie?.cancel();
        this.movie = null;
        this.ticket++;
        this.current = this.scene = this.frame = this.fade = this.holdFrame = null;
        this.scenes = [];
    }
}
