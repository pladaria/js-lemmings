import { TITLE_OUTLINES, ChroniclesHoverOutline } from "../graphics/frontend-outline.mjs";
import { pictureFrame } from "../graphics/frontend.mjs";
import { pointInRegion } from "./hit-regions.mjs";

const figures = {
    egyptian: ["egypt", 0, 168, 160, 106, 70],
    map: ["sign", 0, 131, 132, 48, 48],
    classic: ["classic", 0, 89, 82, 64, 55],
    shadow: ["shadow", 0, 19, 145, 58, 87],
    exit: ["wave", 0, 98, 197, 45, 45],
};
const bongoFrames = [0, 0, 1, 1, 2, 2, 3, 4, 4, 5];
// Advance the whole boat animation at 15 fps, keeping the original sprite holds.
const animationRetraces = 4;
const transitionSounds = {
    classic: [[2, 5]],
    egyptian: [[4, 39]],
    shadow: [[2, 38]],
    map: [
        [5, 36],
        [8, 37],
    ],
    exit: [],
};

/** Native title animation. Selection paths are the original figure waypoints and DEL indices. */
export class ChroniclesTitleAnimation {
    constructor(layout) {
        this.layout = layout;
        this.tick = 0;
        this.action = null;
        this.phase = 0;
        this.request = null;
        this.images = new Map(Object.entries(figures).filter(([name]) => name !== "exit"));
    }

    start(action) {
        if (this.action) return false;
        if (!this.layout.titlePaths[action]) {
            if (!["slots", "options", "tutorial"].includes(action))
                throw new RangeError("Unknown Chronicles title action");
            this.request = { type: action };
        } else {
            this.action = action;
            this.phase = 0;
        }
        return true;
    }

    step() {
        const draws = [],
            sounds = [];
        const draw = (key, picture) => {
            if (picture) {
                this.images.set(key, picture);
                draws.push(picture);
            } else this.images.delete(key);
        };
        const figure = (action) => {
            const point = this.layout.titlePaths[action][this.phase];
            if (!point) {
                draw(action, null);
                // The original uses a small off-screen FONT placeholder after a figure leaves.
                draws.push(["font", 67, -40, -40, 8, 8]);
                return;
            }
            const [bank, , , , width, height] = figures[action];
            draw(action, [bank, point[2], point[0], point[1], width, height]);
        };
        if (this.action === "egyptian") figure("egyptian");
        draw("flame", ["flame", Math.floor(this.tick / 2) % 6, 284, 98, 14, 14]);
        if (this.action === "exit") figure("exit");
        const snakePhase = Math.floor(this.tick / 2) % 51;
        if (snakePhase < 30 && (this.action !== "egyptian" || this.phase === 0))
            draw("snake", ["snake", this.layout.snakeFrames[snakePhase], 214, 104, 40, 40]);
        else draw("snake", null);
        // The snake reacts as the Egyptian figure leaves: its last three pictures sit lower.
        if (this.action === "egyptian" && this.phase >= 8)
            draw("snake", ["snake", 8, 214, 116, 40, 40]);
        draw("bongo", ["bongo", bongoFrames[Math.floor(this.tick / 2) % 10], 180, 203, 72, 81]);
        if (this.action === "map") figure("map");
        if (this.action === "classic") figure("classic");
        if (this.action === "shadow") figure("shadow");
        else if (this.action === "classic") draw("shadow", figures.shadow);
        if (this.action) {
            for (const [phase, id] of transitionSounds[this.action])
                if (phase === this.phase) sounds.push(id);
            if (++this.phase === this.layout.titlePaths[this.action].length)
                this.request = { type: this.action };
        }
        this.tick++;
        return { draws, sounds };
    }
}

export class ChroniclesTitleScreen {
    constructor(picture, art, layout) {
        Object.assign(this, { picture, art, layout });
        this.animation = new ChroniclesTitleAnimation(layout);
        this.retracesLeft = animationRetraces;
        this.outline = new ChroniclesHoverOutline();
        this.pointer = null;
        this.hover = null;
    }

    move(point) {
        this.pointer = point;
        this.hover = this.animation.action
            ? null
            : this.layout.titleControls.find(({ polygon }) => pointInRegion(point, polygon));
    }

    press() {
        if (this.hover) this.animation.start(this.hover.action);
    }

    key({ code }) {
        const action = { F2: "map", F3: "options", F4: "slots", KeyP: "tutorial" }[code];
        if (action) this.animation.start(action);
    }

    step() {
        this.outline.step(this.hover?.action, {
            suppressed: Boolean(this.animation.action),
        });
        if (--this.retracesLeft > 0) return;
        this.retracesLeft = animationRetraces;
        return this.animation.step();
    }

    get request() {
        return this.animation.request;
    }

    set request(value) {
        this.animation.request = value;
    }

    render() {
        const frame = pictureFrame(this.picture);
        for (const picture of this.animation.images.values()) this.art.draw(frame, picture);
        if (this.outline.visible && !this.animation.action)
            this.art.drawOutline(
                frame,
                TITLE_OUTLINES[this.outline.visible.target],
                this.outline.visible.color,
            );
        if (this.hover && !this.animation.action) {
            const [index, width, height, x, bottom] = this.hover.hint;
            this.art.draw(frame, ["cont", index, x, bottom, width, height]);
        }
        return frame;
    }
}
