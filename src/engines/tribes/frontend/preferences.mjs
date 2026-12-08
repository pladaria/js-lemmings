import { TribesScene, within } from "./scene.mjs";

/** PREFS.GAL's settings are edited locally, then accepted together on returning to the menu. */
export class TribesPreferencesScene extends TribesScene {
    constructor(art, text, preferences) {
        super(art, text, { colors: 32, fadeDelay: 25 });
        this.value = { ...preferences.value };
    }

    handleInput(input) {
        if (input.escape) return { screen: "menu" };
        if (!input.leftPressed) return null;
        const point = input.pointer;
        if (within(point, 16, 41, 141, 56)) this.value.input = "mouse";
        else if (within(point, 176, 41, 301, 56)) this.value.input = "joystick";
        else if (within(point, 6, 81, 99, 96)) this.value.sensitivity = 0;
        else if (within(point, 111, 81, 204, 96)) this.value.sensitivity = 1;
        else if (within(point, 216, 81, 309, 96)) this.value.sensitivity = 2;
        else if (within(point, 40, 122, 132, 138)) this.value.music = !this.value.music;
        else if (within(point, 149, 122, 274, 138)) this.value.effects = !this.value.effects;
        else if (within(point, 97, 142, 227, 158)) this.value.mono = !this.value.mono;
        else if (within(point, 127, 183, 190, 192))
            this.accept({ screen: "menu", preferences: this.value }, 10);
        return null;
    }

    draw(input = {}) {
        this.background();
        this.write(12, 54, 3);
        for (const [animation, x, y] of [
            [4, 15, 32],
            [4, 175, 32],
            [5, 110, 73],
            [5, 215, 73],
            [5, 5, 73],
            [5, 38, 114],
            [4, 148, 114],
            [4, 95, 134],
            [7, 128, 182],
        ])
            this.sprite(animation, x, y);
        for (const [index, x, y] of [
            [1, 106, 24],
            [2, 45, 42],
            [3, 198, 42],
            [4, 94, 65],
            [5, 23, 82],
            [6, 131, 82],
            [7, 237, 82],
            [14, 109, 107],
            [8, 52, 124],
            [9, 163, 124],
            [16, 103, 144],
            [13, 142, 184],
        ])
            this.write(index, x, y);
        this.sprite(3, this.value.input === "mouse" ? 115 : 275, 35);
        this.sprite(3, [73, 178, 283][this.value.sensitivity], 75);
        if (this.value.music) this.sprite(3, 106, 117);
        if (this.value.effects) this.sprite(3, 248, 117);
        if (this.value.mono) this.sprite(3, 195, 137);
        this.cursor(input);
        return this.surface;
    }
}
