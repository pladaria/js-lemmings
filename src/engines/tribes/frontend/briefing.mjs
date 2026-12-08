import { createLevelOverview } from "../graphics/overview.mjs";
import { TribesScene, within } from "./scene.mjs";

/** INFO.GAL: native level selection, original thumbnail colors, banners and skill list. */
export class TribesBriefingScene extends TribesScene {
    constructor(art, text, { world, tribe, level, maximum, population, medal }) {
        super(art, text, { colors: 32 });
        this.tribe = tribe;
        this.maximum = maximum;
        this.pointerAnimations = [1, 2, 25];
        this.setLevel(world, level, population, medal);
    }

    setLevel(world, level, population, medal) {
        this.world = world;
        this.level = level;
        this.population = population;
        this.medal = medal;
        this.overview = createLevelOverview(world);
        this.targetPalette = Uint8Array.from(this.art.palettes[this.tribe + 1]);
        // CreateSmallMap loads the style's 128 terrain colors into the upper half of the DAC.
        this.targetPalette.set(world.style.palette.subarray(0, 384), 384);
        this.palette.set(this.targetPalette.subarray(96), 96);
        this.loading = false;
    }

    handleInput(input) {
        if (input.escape) return { screen: "menu" };
        if (this.loading || !input.leftPressed || !input.pointer) return null;
        const change = within(input.pointer, 148, 120, 188, 151)
            ? -1
            : within(input.pointer, 273, 120, 312, 151)
              ? 1
              : 0;
        if (!change) this.accept({ screen: "game" });
        else if (this.level + change >= 0 && this.level + change <= this.maximum) {
            this.loading = true;
            return { screen: "briefing-level", level: this.level + change };
        }
        return null;
    }

    draw(input = {}) {
        this.background();
        this.sprite(this.tribe + 8, 150, 10);
        this.sprite(3, 144, 64);
        this.surface.draw(
            this.overview,
            232 - (this.overview.width >> 1),
            108 - (this.overview.height >> 1),
        );
        this.sprite(5, 152, 127);
        this.sprite(4, 279, 127);
        if (this.level === 0) this.sprite(6, 152, 127);
        if (this.level === this.maximum) this.sprite(6, 280, 127);
        for (let slot = 0; slot < 8; slot++) {
            const skill = this.world.level.skills[slot];
            if (!skill) break;
            const y = slot * 25;
            this.sprite(0, 0, y);
            this.sprite(7, 0, y, skill - 1);
            this.write(skill - 1, 32, y + 13);
            this.text.draw(
                this.surface,
                String(this.world.skillCounts[slot]).padStart(2, "0"),
                32,
                y + 2,
            );
        }
        if (this.medal) {
            this.sprite(21, 152, 64);
            const [x, y] = [
                [0, 0],
                [156, 73],
                [166, 70],
                [161, 66],
            ][this.medal];
            this.sprite(22, x, y, Math.floor(this.age / 2) % 40);
        }
        this.sprite(23, 192, 19, this.population % 10);
        this.sprite(24, 149, 16, Math.floor(this.population / 10));
        this.sprite(20, 144, 14, Math.floor(this.age / 5) % 8);
        // INFO.GAL:04bf..04cb centers the title in this box, starting at row 160.
        this.text.drawBox(this.surface, this.world.level.name, 162, 160, 140, { align: "center" });
        this.write(52, 192, 186);
        this.text.draw(
            this.surface,
            `${Math.floor(this.world.level.timeSeconds / 60)}:` +
                String(this.world.level.timeSeconds % 60).padStart(2, "0"),
            233,
            186,
        );
        this.cursor(input);
        return this.surface;
    }
}
