import { TribesScene, within } from "./scene.mjs";

/** LOAD.GAL/SAVE.GAL retain their eight rows and keyboard-only name editor. */
export class TribesSaveScene extends TribesScene {
    constructor(art, text, progress, { save = false } = {}) {
        super(art, text, { fadeDelay: 25 });
        this.save = save;
        this.names = progress.slots.map((slot) => slot?.name ?? "<Unsaved Position>");
        this.selected = -1;
        this.editing = false;
        this.caret = 0;
        this.pointerAnimations = [2, 3, 4];
    }

    handleInput(input) {
        if (this.editing) {
            for (const key of input.keys ?? []) {
                const name = this.names[this.selected];
                if (key === "Enter" || key === "Escape") this.editing = false;
                else if (key === "ArrowLeft") this.caret = Math.max(0, this.caret - 1);
                else if (key === "ArrowRight") this.caret = Math.min(name.length, this.caret + 1);
                else if (key === "Backspace" && this.caret > 0) {
                    this.names[this.selected] =
                        name.slice(0, this.caret - 1) + name.slice(this.caret);
                    this.caret--;
                } else if (key === "Delete")
                    this.names[this.selected] =
                        name.slice(0, this.caret) + name.slice(this.caret + 1);
                else if (/^[ -z]$/.test(key)) {
                    // L2:24ed finishes editing when another character is typed at the limit.
                    if (name.length === 20) this.editing = false;
                    else {
                        this.names[this.selected] =
                            name.slice(0, this.caret) + key + name.slice(this.caret);
                        this.caret++;
                    }
                }
            }
            return null;
        }
        if (input.escape) return { screen: "menu" };
        if (!input.leftPressed) return null;
        if (within(input.pointer, 200, 160, 264, 192)) this.accept({ screen: "menu" }, 8);
        else if (within(input.pointer, 56, 160, 100, 192))
            this.accept(
                this.selected < 0
                    ? { screen: "menu" }
                    : {
                          screen: this.save ? "save-slot" : "load-slot",
                          slot: this.selected,
                          name: this.names[this.selected],
                      },
                8,
            );
        else if (within(input.pointer, 40, 26, 280, 154)) {
            const row = Math.trunc((input.pointer.y - 10) / 16) - 1;
            if (row >= 8) return null;
            this.selected = row;
            if (this.save) {
                this.names[this.selected] = "";
                this.editing = true;
                this.caret = 0;
            }
        }
        return null;
    }

    draw(input = {}) {
        this.background();
        this.box(this.save ? 5 : 0, 0, 4, 320);
        for (let row = 0; row < 8; row++) {
            const y = 26 + row * 16;
            if (row === this.selected) this.sprite(5, 50, y, row);
            const name = this.names[row];
            const display =
                this.editing && row === this.selected
                    ? name.slice(0, this.caret) + "_" + name.slice(this.caret + 1)
                    : name;
            this.text.draw(this.surface, display, 160, y, { align: "center" });
        }
        this.sprite(1, 56, 160);
        this.sprite(1, 200, 160);
        this.box(this.save ? 6 : 1, 56, 169, 64);
        this.box(2, 200, 169, 64);
        if (!this.editing) this.cursor(input);
        return this.surface;
    }
}
