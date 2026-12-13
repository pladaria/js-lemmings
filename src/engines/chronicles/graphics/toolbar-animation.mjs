import { ToolKind } from "../tools.mjs";

import { ToolbarAction } from "../input/action-types.mjs";
const actionClips = new Map([
    [ToolbarAction.TURN, { first: 67, count: 16, delay: 1, x: 1 }],
    [ToolbarAction.BLOCK, { first: 83, count: 16, delay: 1, x: 36 }],
    [ToolbarAction.JUMP, { first: 99, count: 14, delay: 1, x: 71 }],
    [ToolbarAction.USE, { first: 113, count: 8, delay: 2, x: 106 }],
    [ToolbarAction.DROP, { first: 121, count: 10, delay: 2, x: 141 }],
]);
// Resident table 1d7a maps tool IDs to each TPANL picture/three-frame animation group.
export const TOOL_PANEL_BASE = new Map([
    [ToolKind.BRICK, 184],
    [ToolKind.BOMB, 149],
    [ToolKind.SPADE, 189],
    [ToolKind.HADOKEN, 179],
    [ToolKind.SUCKER, 164],
    [ToolKind.UMBRELLA, 144],
    [ToolKind.SHIMMY, 169],
    [ToolKind.CLOCK, 159],
    [ToolKind.SWIM, 174],
    [ToolKind.GRENADE, 154],
]);
const byte = (value) => value & 255;

/** Resident 8aea/88bc advances toolbar clips independently of world pause. */
export class ChroniclesToolbarAnimation {
    constructor() {
        this.selected = ToolbarAction.TURN;
        this.actionFrame = this.pauseFrame = this.fastFrame = 0;
        this.actionRemaining = 1;
        this.pauseRemaining = 2;
        this.fastRemaining = 6;
        this.throttleRemaining = 3;
    }

    select(action) {
        if (!actionClips.has(action)) throw new RangeError("Invalid Chronicles toolbar action");
        this.selected = action;
        this.actionFrame = 0;
        this.actionRemaining = 1;
    }

    step({ paused = false, fastForward = false, toolKind = null, disabled = false } = {}) {
        if (disabled) return [];
        if (fastForward) {
            this.throttleRemaining = byte(this.throttleRemaining - 1);
            if (this.throttleRemaining) return [];
            this.throttleRemaining = 3;
        }
        const images = [];
        if (paused) {
            this.pauseRemaining = byte(this.pauseRemaining - 1);
            if (!this.pauseRemaining) {
                this.pauseRemaining = 2;
                images.push({ x: 250, y: 1, frame: 133 + this.pauseFrame });
                this.pauseFrame = (this.pauseFrame + 1) % 11;
            }
        }
        if (fastForward) {
            this.fastRemaining = byte(this.fastRemaining - 1);
            if (!this.fastRemaining) {
                this.fastRemaining = 6;
                images.push({ x: 215, y: 1, frame: 131 + this.fastFrame });
                this.fastFrame = (this.fastFrame + 1) % 2;
            }
        }
        this.actionRemaining = byte(this.actionRemaining - 1);
        if (!this.actionRemaining) {
            let clip = actionClips.get(this.selected);
            if (this.selected === ToolbarAction.USE && toolKind) {
                const base = TOOL_PANEL_BASE.get(toolKind);
                if (base === undefined) throw new RangeError("Invalid Chronicles panel tool");
                clip = { first: base + 2, count: 3, delay: 2, x: 106 };
            }
            images.push({ x: clip.x, y: 1, frame: clip.first + this.actionFrame });
            this.actionFrame = (this.actionFrame + 1) % clip.count;
            this.actionRemaining = clip.delay;
        }
        return images;
    }
}
