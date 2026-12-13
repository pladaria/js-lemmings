import { CHRONICLES_DEFAULT_PREFERENCES, CHRONICLES_POINTER_SENSITIVITIES } from "../progress.mjs";
import { pictureFrame } from "../graphics/frontend.mjs";
import { pointInRegion } from "./hit-regions.mjs";

/** Original options are edited as a draft: OK persists, Cancel restores, Reset stays open. */
export class ChroniclesOptionsScreen {
    constructor(background, art, layout, preferences, onPreview = null) {
        Object.assign(this, { background, art, preferences, onPreview });
        this.layout = layout.options;
        this.value = { ...preferences.value };
        this.pointer = null;
        this.dragging = false;
        this.request = null;
    }

    move(point) {
        this.pointer = point;
        if (point && this.dragging) {
            let closest = 0;
            const centers = this.layout.sliderX.map((x) => x + 17);
            for (let index = 1; index < centers.length; index++)
                if (Math.abs(point.x - centers[index]) < Math.abs(point.x - centers[closest]))
                    closest = index;
            this.value.pointerSensitivity = CHRONICLES_POINTER_SENSITIVITIES[closest];
        }
    }

    press() {
        const control = this.layout.buttons.find(({ polygon }) =>
            pointInRegion(this.pointer, polygon),
        );
        if (control?.field) this.value[control.field] = control.value;
        else if (control?.id === "ok") {
            this.preferences.update(this.value);
            this.request = { type: "title" };
        } else if (control?.id === "cancel") this.cancel();
        else if (control?.id === "reset")
            // Original 7b6a defaults to SVGA, Kids, both sound sources and sensitivity 50.
            this.value = { ...CHRONICLES_DEFAULT_PREFERENCES, svgaMap: true };
        else if (["faster", "slower"].includes(control?.id)) {
            const index = CHRONICLES_POINTER_SENSITIVITIES.indexOf(this.value.pointerSensitivity);
            this.value.pointerSensitivity =
                CHRONICLES_POINTER_SENSITIVITIES[
                    Math.max(0, Math.min(6, index + (control.id === "faster" ? -1 : 1)))
                ];
        } else if (this.pointer) {
            const index = CHRONICLES_POINTER_SENSITIVITIES.indexOf(this.value.pointerSensitivity),
                x = this.layout.sliderX[index];
            this.dragging = pointInRegion(this.pointer, [x, 172, x + 22, 172, x + 22, 200, x, 200]);
        }
        this.onPreview?.(this.request ? this.preferences.value : this.value);
    }

    release() {
        this.dragging = false;
    }

    cancel() {
        this.request = { type: "title" };
        this.onPreview?.(this.preferences.value);
    }

    key({ code }) {
        if (code === "Escape" || code === "F1") this.cancel();
    }

    buttonDraws() {
        return this.layout.buttons.flatMap((control) =>
            control.field ? control.draws[Number(this.value[control.field])] : control.draws,
        );
    }

    sliderDraws() {
        const index = CHRONICLES_POINTER_SENSITIVITIES.indexOf(this.value.pointerSensitivity);
        return [
            ["cont", 12, 32, 187, 158, 5],
            ["cont", 17, this.layout.sliderX[index], 197, 34, 28],
        ];
    }

    render() {
        const frame = pictureFrame(this.background);
        for (const draw of [...this.sliderDraws(), ...this.buttonDraws()])
            this.art.draw(frame, draw);
        return frame;
    }
}
