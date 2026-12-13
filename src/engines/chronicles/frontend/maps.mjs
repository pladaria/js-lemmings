import { drawFrontendLine } from "../graphics/frontend-line.mjs";
import { mapOutlineName, ChroniclesHoverOutline } from "../graphics/frontend-outline.mjs";
import { pictureFrame } from "../graphics/frontend.mjs";
import { pointInRegion } from "./hit-regions.mjs";

/** The map uses the original irregular island outlines, independently of tribe numbering. */
export class ChroniclesMapScreen {
    constructor(picture, art, layout, animation = { color: 49 }) {
        Object.assign(this, { picture, art, layout, animation });
        this.outline = new ChroniclesHoverOutline({ animation });
        this.hover = null;
        this.request = null;
    }

    move(point) {
        this.hover = (
            this.picture?.width === 640 ? this.layout.svgaMapControls : this.layout.mapControls
        ).find(({ polygon }) => pointInRegion(point, polygon));
    }

    press() {
        if (this.hover)
            this.request = this.hover.tribe
                ? { type: "tribe", tribe: this.hover.tribe }
                : { type: "title" };
    }

    key({ code }) {
        if (code === "Escape" || code === "F1") this.request = { type: "title" };
        else if (["Digit1", "Digit2", "Digit3"].includes(code))
            this.request = { type: "tribe", tribe: [3, 2, 1][Number(code.at(-1)) - 1] };
    }

    step() {
        this.outline.step(
            this.hover ? mapOutlineName(this.hover.tribe, this.picture?.width === 640) : null,
        );
    }

    render() {
        const frame = pictureFrame(this.picture);
        if (this.outline.visible)
            this.art.drawOutline(frame, this.outline.visible.target, this.outline.visible.color);
        if (this.hover) {
            const [index, width, height, x, bottom] = this.hover.hint;
            this.art.draw(frame, ["cont", index, x, bottom, width, height]);
        }
        return frame;
    }
}

/** Original 5459/5650/5856: level and survivor counter requests, including their color quirks. */
export function chroniclesMapCounters(tribe, level, saved) {
    const base = (tribe - 1) * 10,
        levelBottom = [191, 175, 202][tribe - 1],
        savedBottom = [217, 203, 225][tribe - 1];
    const draws = [],
        digit = (value, x, bottom, palette) =>
            draws.push(["font", palette + value, x, bottom, 10, 11]);
    const pair = (count, bottom, palette) => {
        digit(Math.floor(count / 10), 151, bottom, palette);
        digit(count % 10, 160, bottom, palette);
    };
    if (level < 10) digit(level, 156, levelBottom, base);
    else pair(level, levelBottom, base);
    if (saved < 9) digit(saved, 156, savedBottom, 0);
    else if (saved === 9 || saved === 100) {
        const palette = tribe === 1 ? 0 : 10;
        digit(1, 150, savedBottom, palette);
        digit(0, 159, savedBottom, palette);
        digit(0, 168, savedBottom, palette);
    } else pair(saved, savedBottom, base);
    return draws;
}

export class ChroniclesTribeScreen {
    constructor(picture, art, layout, campaign, tribe) {
        this.picture = picture;
        this.art = art;
        this.layout = layout.tribes[tribe];
        this.campaign = campaign;
        this.tribe = tribe;
        this.unlocked = Math.min(30, campaign.firstUnfinished(tribe));
        this.selectedLevel = this.unlocked;
        this.hover = -1;
        this.request = null;
    }

    move(point) {
        this.hover = this.layout.regions.findIndex((polygon) => pointInRegion(point, polygon));
        if (this.hover >= 2 && this.hover - 1 <= this.unlocked) this.selectedLevel = this.hover - 1;
    }

    press(button = 0) {
        if (button === 2) {
            if (this.hover >= 2 && this.hover - 1 <= this.unlocked)
                this.request = {
                    type: "level",
                    tribe: this.tribe,
                    level: this.hover - 1,
                    replay: true,
                };
            return;
        }
        if (this.hover === 0) this.request = { type: "map" };
        else if (this.hover === 1) this.request = { type: "replay-save", tribe: this.tribe };
        else if (this.hover >= 2 && this.hover - 1 <= this.unlocked)
            this.request = { type: "level", tribe: this.tribe, level: this.hover - 1 };
    }

    key({ code }) {
        if (code === "Escape" || code === "F1") this.request = { type: "title" };
        else if (code === "F2") this.request = { type: "map" };
    }

    render() {
        const frame = pictureFrame(this.picture);
        for (let index = 0; index < this.unlocked; index++) {
            drawFrontendLine(frame, this.layout.path[index], 243);
            this.art.draw(frame, this.layout.nodes[index]);
        }
        if (this.hover >= 2 && this.hover - 1 <= this.unlocked) {
            const [, , x, bottom] = this.layout.nodes[this.hover - 2],
                index = [34, 36, 38][this.tribe - 1];
            this.art.draw(frame, ["cont", index, x, bottom, 8, 8]);
        }
        const saved = this.selectedLevel
            ? this.campaign.previousPopulation(this.tribe, this.selectedLevel)
            : 0;
        for (const draw of chroniclesMapCounters(this.tribe, this.selectedLevel, saved))
            this.art.draw(frame, draw);
        return frame;
    }
}
