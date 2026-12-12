import { ToolbarAction } from "../input/action-types.mjs";
import { drawIndexedSprite } from "./world.mjs";
import { ChroniclesToolbarAnimation, TOOL_PANEL_BASE } from "./toolbar-animation.mjs";

const BUTTON_WIDTH = 34;
const BUTTON_HEIGHT = 38;
const BUTTON_STEP = 35;
const TOOL_BUTTON_X = 106;
const DIGIT_FIRST = 194;
const DIGIT_BACKGROUND = 204;

/** TPANL animations are deltas: retain their pixels between updates, as the original panel does. */
export class ChroniclesToolbar {
    constructor(tribe) {
        this.tribe = tribe;
        this.animation = new ChroniclesToolbarAnimation();
        this.tool = null;
        this.paused = this.fastForward = this.nuking = false;
        this.elapsed = 0;
        this.frame = { width: 320, height: 40, pixels: new Uint8Array(tribe.panel.pixels) };
        this.button(1, true);
    }

    button(x, pressed) {
        const source = pressed ? this.tribe.pressedPanel : this.tribe.panel;
        for (let y = 1; y <= BUTTON_HEIGHT; y++) {
            const offset = y * source.width + x;
            this.frame.pixels.set(source.pixels.subarray(offset, offset + BUTTON_WIDTH), offset);
        }
    }

    restartAction() {
        this.animation.actionFrame = 0;
        this.animation.actionRemaining = 1;
    }

    select(action) {
        if (action === this.animation.selected) return;
        const previous = this.animation.selected;
        this.animation.select(action);
        this.button((previous - 1) * BUTTON_STEP + 1, false);
        this.button((action - 1) * BUTTON_STEP + 1, true);
        if (this.tool) this.toolPicture();
    }

    delta(frame, x, y) {
        drawIndexedSprite(this.frame, this.tribe.panelData.delta(frame), x, y);
    }

    quantity(value, { clear = false } = {}) {
        // Resident 83e7 centers one, two or three 8x7 glyphs using nine-pixel advances.
        const digits = String(value).split("").map(Number);
        const x = digits.length === 1 ? 119 : digits.length === 2 ? 115 : 111;
        for (let index = 0; index < digits.length; index++)
            drawIndexedSprite(
                this.frame,
                this.tribe.panelData.picture(
                    clear
                        ? DIGIT_BACKGROUND + Number(this.animation.selected === ToolbarAction.USE)
                        : DIGIT_FIRST + digits[index],
                    8,
                    7,
                    { transparent: clear ? null : 0 },
                ),
                x + index * 9,
                30,
            );
    }

    toolPicture() {
        const base = TOOL_PANEL_BASE.get(this.tool.kind);
        if (base === undefined) throw new RangeError("Invalid Chronicles toolbar tool");
        // TPANL stores forty pixels per row; 8504/0d22 displays only thirty-four.
        const background = this.tribe.panelData.picture(
            base + Number(this.animation.selected === ToolbarAction.USE),
            40,
            38,
            { transparent: null },
        );
        drawIndexedSprite(this.frame, background, TOOL_BUTTON_X, 1, { width: BUTTON_WIDTH });
        this.quantity(0, { clear: true });
        this.quantity(this.tool.quantity);
    }

    setTool(tool) {
        if (tool?.kind !== this.tool?.kind) {
            this.tool = tool ? { ...tool } : null;
            if (tool) this.toolPicture();
            else this.button(TOOL_BUTTON_X, this.animation.selected === ToolbarAction.USE);
            if (this.animation.selected === ToolbarAction.USE) this.restartAction();
        } else if (tool && tool.quantity !== this.tool.quantity) {
            this.quantity(this.tool.quantity, { clear: true });
            this.tool = { ...tool };
            this.quantity(tool.quantity);
        }
    }

    setStates({ paused, fastForward }) {
        if (paused !== this.paused) {
            this.paused = paused;
            this.button(250, paused);
            if (paused) {
                this.animation.pauseFrame = 0;
                this.animation.pauseRemaining = 2;
            }
        }
        if (fastForward !== this.fastForward) {
            this.fastForward = fastForward;
            this.button(215, fastForward);
            if (fastForward) {
                this.animation.fastFrame = 0;
                this.animation.fastRemaining = 6;
                this.animation.throttleRemaining = 3;
            }
        }
    }

    step({ paused = false, fastForward = false, tool = null, disabled = false } = {}) {
        this.setStates({ paused, fastForward });
        this.setTool(tool);
        for (const image of this.animation.step({
            paused,
            fastForward,
            toolKind: tool?.kind ?? null,
            disabled,
        }))
            this.delta(image.frame, image.x, image.y);
    }

    render(world, { fastForward = this.fastForward, tool = this.tool } = {}) {
        this.setStates({ paused: world.paused, fastForward });
        this.setTool(tool);
        if (this.nuking !== Boolean(world.nukeCountdown)) {
            this.nuking = Boolean(world.nukeCountdown);
            this.button(285, this.nuking);
        }
        if (this.elapsed !== world.clock.elapsed) {
            this.elapsed = world.clock.elapsed;
            for (let y = 0; y < 40; y++) {
                const offset = y * 320 + 176;
                this.frame.pixels.set(
                    this.tribe.panel.pixels.subarray(offset, offset + 39),
                    offset,
                );
            }
            // Resident 8b17 reconstructs accumulated clock deltas after rewind or a full redraw.
            const minute = Math.floor(this.elapsed / 60);
            const second = this.elapsed % 60;
            for (let frame = 60; frame < 60 + minute; frame++) this.delta(frame, 184, 9);
            for (let frame = 0; frame < second; frame++) this.delta(frame, 177, 1);
        }
        this.frame.palette = world.ending?.fade?.colors ?? world.level.palette;
        return this.frame;
    }
}
