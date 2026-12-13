import { CHRONICLES_SAVE_NAME_LENGTH, CHRONICLES_SAVE_SLOTS } from "../progress.mjs";
import { pictureFrame } from "../graphics/frontend.mjs";
import { drawIndexedSprite } from "../graphics/world.mjs";
import { pointInRegion } from "./hit-regions.mjs";

/** The original Load/Save sheet retains eight name fields and three tribe progress strips. */
export class ChroniclesSaveScreen {
    constructor(background, art, text, progress) {
        Object.assign(this, { background, art, text, progress });
        this.pointer = null;
        this.editing = null;
        this.name = "";
        this.request = null;
    }

    move(point) {
        this.pointer = point;
    }

    press() {
        if (!this.pointer || this.editing !== null) return;
        if (pointInRegion(this.pointer, [14, 1, 76, 1, 76, 19, 14, 19])) {
            this.request = { type: "title" };
            return;
        }
        for (let index = 0; index < CHRONICLES_SAVE_SLOTS; index++) {
            const bottom = 41 + index * 26;
            const hit = (left, right) =>
                pointInRegion(this.pointer, [
                    left,
                    bottom - 20,
                    right,
                    bottom - 20,
                    right,
                    bottom,
                    left,
                    bottom,
                ]);
            const slot = this.progress.slots[index];
            if (hit(1, 44) && slot) {
                this.progress.loadSlot(index);
                this.request = { type: "title" };
            } else if (hit(46, 89) && slot) {
                this.progress.saveSlot(index, slot.name);
                this.request = { type: "title" };
            } else if (hit(92, 249)) {
                this.editing = index;
                this.name = slot?.name ?? "";
            }
        }
    }

    key(event) {
        if (this.editing === null) {
            if (event.code === "Escape" || event.code === "F1") this.request = { type: "title" };
            return;
        }
        if (event.code === "Escape") this.editing = null;
        else if (event.code === "Backspace") this.name = this.name.slice(0, -1);
        else if (event.code === "Enter") {
            this.progress.saveSlot(this.editing, this.name);
            this.editing = null;
            this.request = { type: "title" };
        } else if (
            event.key?.length === 1 &&
            /^[\x20-\x7e]$/.test(event.key) &&
            this.name.length < CHRONICLES_SAVE_NAME_LENGTH &&
            !event.ctrlKey &&
            !event.metaKey
        )
            this.name += event.key;
    }

    progressStrips(frame, levels, x, firstBottom) {
        for (let tribe = 0; tribe < 3; tribe++) {
            const bottom = firstBottom + tribe * 6,
                image = this.art.image("cont", 8 + tribe, 60, 5);
            drawIndexedSprite(frame, image, x, bottom - 4, {
                width: Math.min(60, levels[tribe] * 2 + 1),
            });
        }
    }

    render() {
        const frame = pictureFrame(this.background);
        for (let index = 0; index < CHRONICLES_SAVE_SLOTS; index++) {
            const bottom = 41 + index * 26,
                editing = this.editing === index,
                summary = this.progress.slotSummary(index);
            this.art.draw(frame, ["cont", Number(editing), 92, bottom, 225, 21]);
            this.art.draw(frame, ["cont", summary ? 2 : 41, 1, bottom, 44, 21]);
            this.art.draw(frame, ["cont", summary ? 3 : 42, 46, bottom, 44, 21]);
            const name = editing ? `${this.name}_` : (summary?.name ?? "<empty>");
            this.text.draw(frame, name, 173, bottom - 7, { color: 1 });
            this.progressStrips(frame, summary?.levels ?? [0, 0, 0], 250, bottom - 14);
        }
        this.art.draw(frame, ["cont", 11, 128, 19, 86, 19]);
        this.progressStrips(
            frame,
            this.progress.campaign.tribes.map(({ id }) =>
                this.progress.campaign.firstUnfinished(id),
            ),
            140,
            6,
        );
        this.art.draw(frame, ["cont", 6, 14, 19, 63, 21]);
        return frame;
    }
}
