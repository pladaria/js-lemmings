import { TribesScene, within } from "./scene.mjs";

/** MEDALS.GAL allows the header's loss allowance before grading additional losses. */
export function gradeTribesResult(saved, population, allowedLoss) {
    if (saved === 0) return { medal: 0, message: 4 };
    const excessLoss = population - saved - allowedLoss;
    const half = Math.trunc(population / 2);
    const medal = excessLoss <= 0 ? 3 : excessLoss > half ? 1 : 2;
    const message =
        excessLoss > half
            ? excessLoss - half <= 6
                ? 15 - (excessLoss - half)
                : 9
            : excessLoss <= 0
              ? 22
              : excessLoss <= 7
                ? 22 - excessLoss
                : 15;
    return { medal, message };
}

export class TribesResultsScene extends TribesScene {
    constructor(art, text, { saved, population, allowedLoss, finalLevel = false }) {
        super(art, text, { colors: 32, fadeDelay: 5 });
        this.saved = saved;
        this.finalLevel = finalLevel;
        Object.assign(this, gradeTribesResult(saved, population, allowedLoss));
        this.pointerAnimations = [0, 1, 7];
    }

    handleInput(input) {
        if (input.escape) return { screen: "menu" };
        if (this.age < 40 || !input.leftPressed) return null;
        const point = input.pointer;
        let screen = null;
        if (this.saved) {
            if (within(point, 32, 152, 96, 184)) screen = this.finalLevel ? "awards" : "next";
            else if (within(point, 128, 152, 196, 184)) screen = "retry";
            else if (within(point, 224, 152, 288, 184)) screen = "menu";
        } else {
            if (within(point, 64, 152, 128, 184)) screen = "retry";
            else if (within(point, 192, 152, 256, 184)) screen = "menu";
        }
        if (screen) this.accept({ screen, resultMedal: this.medal }, 8);
        return null;
    }

    playAudio(audio) {
        if (this.age === 17 && this.saved) audio.playFanfare(this.medal);
    }

    draw(input = {}) {
        this.background();
        if (this.saved) {
            this.sprite(2, 30, 25);
            if (this.age >= 17) {
                const [x, y] = [
                    [0, 0],
                    [43, 64],
                    [85, 54],
                    [64, 44],
                ][this.medal];
                const phase = Math.min(20, Math.floor((this.age - 17) / 3));
                this.sprite(3, x, y, phase);
                if (this.medal === 3) this.sprite(4, 64, 44, phase);
                else if (this.medal === 2) this.sprite(5, 85, 54, phase);
            }
            this.box(this.message, 128, 64, 191);
            this.write(2, 144, 16);
            if (this.saved !== 1) this.write(3, 296, 16);
            this.text.draw(
                this.surface,
                String(this.saved),
                this.saved < 10 ? 228 : this.saved < 20 ? 225 : 223,
                16,
            );
            for (const x of [32, 128, 224]) this.sprite(6, x, 152);
            this.box(this.finalLevel ? 8 : 7, 32, 156, 64);
            this.box(5, 128, 156, 64);
            this.box(6, 224, 162, 64);
        } else {
            this.box(4, 0, 48, 319);
            this.sprite(6, 64, 152);
            this.sprite(6, 192, 152);
            this.box(5, 64, 156, 64);
            this.box(6, 192, 162, 64);
        }
        this.cursor(input);
        return this.surface;
    }
}
