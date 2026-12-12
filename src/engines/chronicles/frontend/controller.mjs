import { ChroniclesFrontendTransition, chroniclesMenuUsesFade } from "./transition.mjs";
import { ChroniclesFrontendArt } from "../graphics/frontend.mjs";
import { ChroniclesFrontendText } from "../graphics/frontend-text.mjs";
import { ChroniclesTitleScreen } from "./title.mjs";
import { ChroniclesMapScreen, ChroniclesTribeScreen } from "./maps.mjs";
import { ChroniclesOptionsScreen } from "./options.mjs";
import { ChroniclesSaveScreen } from "./saves.mjs";
import { ChroniclesReplayDialog } from "./replay-dialog.mjs";
import { ChroniclesFrontendState as State } from "./states.mjs";

const titleTribes = Object.freeze({ classic: 1, shadow: 2, egyptian: 3 });

/** Native menu transitions keep rendering and browser events separate from campaign rules. */
export class ChroniclesFrontend {
    constructor(
        resources,
        layout,
        progress,
        preferences,
        {
            onLevel,
            onTutorial,
            onExit,
            onAudioPreview = null,
            onReplaySave = null,
            hasReplay = null,
        } = {},
    ) {
        Object.assign(this, {
            resources,
            layout,
            progress,
            preferences,
            onLevel,
            onTutorial,
            onExit,
            onAudioPreview,
            onReplaySave,
            hasReplay,
        });
        this.state = State.LOADING;
        this.scene = null;
        this.loading = true;
        this.destroyed = false;
        this.transitionId = 0;
        this.pending = null;
        this.pointer = null;
        this.background = null;
        this.outlineAnimation = { color: 49 };
    }

    async start() {
        const banks = await this.resources.loadFrontend();
        if (this.destroyed) return;
        this.art = new ChroniclesFrontendArt(banks);
        this.text = new ChroniclesFrontendText(banks.textFont);
        await this.show({ type: State.TITLE });
    }

    async titleBackground() {
        if (this.state === State.TITLE && this.scene) return this.scene.render();
        const picture = await this.resources.loadPicture("ark");
        return new ChroniclesTitleScreen(picture, this.art, this.layout).render();
    }

    async show(request) {
        const ticket = ++this.transitionId;
        const previous = this.state;
        const outgoing = [State.LEVEL, State.TUTORIAL].includes(previous)
            ? null
            : (this.scene?.render() ?? null);
        this.transition = null;
        this.loading = true;
        const { type } = request;
        let scene;
        if (type === State.TITLE) {
            const picture = await this.resources.loadPicture("ark");
            scene = new ChroniclesTitleScreen(picture, this.art, this.layout);
        } else if (type === State.MAP) {
            const picture = await this.resources.loadPicture(
                this.preferences.value.svgaMap ? "smap" : "map",
            );
            scene = new ChroniclesMapScreen(picture, this.art, this.layout, this.outlineAnimation);
        } else if (type === State.TRIBE) {
            const { tribe } = request,
                configuration = this.layout.tribes[tribe];
            if (!configuration) throw new RangeError("Unknown Chronicles tribe screen");
            const picture = await this.resources.loadPicture(configuration.picture);
            scene = new ChroniclesTribeScreen(
                picture,
                this.art,
                this.layout,
                this.progress.campaign,
                tribe,
            );
        } else if (type === State.OPTIONS || type === State.SAVES) {
            const background = await this.titleBackground();
            scene =
                type === State.OPTIONS
                    ? new ChroniclesOptionsScreen(
                          background,
                          this.art,
                          this.layout,
                          this.preferences,
                          this.onAudioPreview,
                      )
                    : new ChroniclesSaveScreen(background, this.art, this.text, this.progress);
        } else throw new RangeError(`Unknown Chronicles frontend screen: ${type}`);
        if (this.destroyed || ticket !== this.transitionId) return;
        this.dialog = null;
        this.scene = scene;
        this.state = type;
        this.loading = false;
        this.scene.move?.(this.pointer);
        if (chroniclesMenuUsesFade(previous, type))
            this.transition = new ChroniclesFrontendTransition(this.scene.render(), outgoing);
    }

    async dispatch(request) {
        if (request.type === "replay-save") {
            await this.onReplaySave?.(request);
            return;
        }
        if (request.type === "exit") {
            this.onExit?.();
            return;
        }
        if (request.type in titleTribes) {
            const tribe = titleTribes[request.type],
                level = Math.min(30, this.progress.campaign.firstUnfinished(tribe));
            if (!level) return;
            request = { type: State.LEVEL, tribe, level };
        }
        if (request.type === State.LEVEL) {
            const { tribe, level } = request;
            if (!this.progress.canPlay(tribe, level)) return;
            if (request.replay && !this.hasReplay?.(tribe, level)) return;
            this.state = State.LEVEL;
            this.loading = true;
            await this.onLevel?.({
                tribe,
                level,
                id: (tribe - 1) * 100 + level,
                population: this.progress.entryPopulation(tribe, level),
                adults: this.preferences.value.adults,
                ...(request.replay ? { replay: true } : {}),
            });
            this.loading = false;
        } else if (request.type === State.TUTORIAL) {
            this.state = State.TUTORIAL;
            this.loading = true;
            await this.onTutorial?.({ id: 990, population: 10 });
            this.loading = false;
        } else await this.show(request);
    }

    move(point) {
        this.pointer = point;
        if (!this.loading && !this.transition && !this.dialog) this.scene?.move?.(point);
    }

    press(button = 0) {
        if (!this.loading && !this.transition && !this.dialog) this.scene?.press?.(button);
    }

    release() {
        this.scene?.release?.();
    }

    key(event) {
        if (this.loading || this.transition) return;
        if (this.dialog) return this.dialog.key(event);
        if (this.state === State.TITLE && event.code === "Escape") this.onExit?.();
        else this.scene?.key?.(event);
    }

    /** The caller awaits pending transitions before admitting another frontend update. */
    step() {
        if (this.destroyed) return [];
        if (this.transition) {
            this.transition.step();
            if (this.transition.finished) {
                this.transition = null;
                this.scene?.move?.(this.pointer);
            }
            return [];
        }
        if (this.loading || this.pending || this.dialog) return [];
        const events = this.scene?.step?.();
        if (this.scene?.request) {
            const request = this.scene.request;
            this.scene.request = null;
            this.pending = this.dispatch(request).finally(() => {
                this.pending = null;
            });
        }
        return events?.sounds ?? [];
    }

    render() {
        if (this.transition) return this.transition.render();
        if ([State.LEVEL, State.TUTORIAL].includes(this.state)) return null;
        const frame = this.scene?.render() ?? null;
        if (frame && this.dialog) return this.dialog.render(frame);
        if (frame && this.pointer && this.scene?.animation?.action !== "exit") {
            const large = frame.width === 640,
                size = large ? 32 : 16;
            // Overlay 1:4ac4 uses the original CURS images, with their top at mouseY + 1.
            this.art.draw(frame, [
                "curs",
                Number(large),
                this.pointer.x,
                this.pointer.y + size,
                size,
                size,
            ]);
        }
        return frame;
    }

    replayDialog(kind, tribe, onClose = null) {
        this.dialog = new ChroniclesReplayDialog(kind, tribe, this.art, this.text, (accepted) => {
            this.dialog = null;
            this.scene?.move?.(this.pointer);
            onClose?.(accepted);
        });
    }

    destroy() {
        this.destroyed = true;
        this.transitionId++;
        this.transition = this.scene = null;
    }
}
