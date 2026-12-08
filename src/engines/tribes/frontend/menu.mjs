import { mainMenuAction, tribeAtMapPoint } from "../selection-screens.mjs";
import { TribesScene } from "./scene.mjs";

export class TribesMenuScene extends TribesScene {
    handleInput(input) {
        if (input.escape) return { screen: "exit" };
        if (!input.leftPressed || !input.pointer) return null;
        const action = mainMenuAction(input.pointer.x, input.pointer.y);
        if (action) {
            this.audio?.stopMusic();
            this.accept({ screen: action });
        }
        return null;
    }
}

const MAP_LABELS = [1, 11, 8, 4, 12, 5, 2, 3, 6, 9, 7, 10, 15];
const MAP_LABEL_X = [9, 13, 3, 12, 4, 5, 4, 7, 15, 10, 15, 12, 22];
const FLYING_TRIBES = [10, 8, 5, 3, 0, 6, 4, 7, 1, 11, 9, 2];
const FLIGHT_STARTS = [
    [-41, -154],
    [69, -154],
    [185, -133],
    [279, -64],
    [282, 46],
    [169, 128],
    [67, 148],
    [-67, 154],
    [-167, 126],
    [-259, 57],
    [-261, -57],
    [-141, -133],
];
const FLIGHT_ENDS = [
    [145, 77],
    [157, 78],
    [157, 83],
    [161, 91],
    [149, 97],
    [154, 104],
    [153, 110],
    [138, 105],
    [134, 102],
    [131, 97],
    [131, 87],
    [136, 80],
];

/** MAP.GAL has independent island animations and twelve flying tribe markers. */
export class TribesMapScene extends TribesScene {
    constructor(art, text, progress, { ending = null } = {}) {
        super(art, text);
        this.progress = progress;
        this.ending = ending;
        this.pointerAnimations = [0, 0, 0];
        this.interval = 2;
    }

    handleInput(input) {
        if (this.ending) return this.age >= 150 ? { screen: this.ending } : null;
        if (input.escape) return { screen: "menu" };
        if (this.age <= 50 || !input.leftPressed || !input.pointer) return null;
        const tribe = tribeAtMapPoint(input.pointer.x, input.pointer.y);
        this.accept(tribe === 12 ? { screen: "awards" } : { screen: "play", tribe }, 1);
        return null;
    }

    playAudio(audio) {
        // Amiga 1ec60: the completed campaign's map holds 70 more frames after this cue.
        if (this.ending && this.age === 80) audio.playEffect(57);
    }

    draw(input = {}) {
        this.background();
        for (const [animation, x, y, duration] of [
            [1, 232, 59, 2],
            [3, 117, 144, 2],
            [2, 288, 141, 3],
            [4, 44, 151, 3],
            [5, 47, 104, 2],
        ]) {
            const count = this.art.sprites.animations[animation].length;
            this.sprite(animation, x, y, Math.floor(this.age / duration) % count);
        }
        if (this.age >= 45)
            for (let index = 0; index < 12; index++) {
                const tribe = FLYING_TRIBES[index];
                const remaining = 10 - this.progress.unlockedLevels(tribe);
                const phase = Math.max(remaining * 5, 65 - Math.floor((this.age - 45) / 2));
                const [dx, dy] = FLIGHT_STARTS[index];
                const [x, y] = FLIGHT_ENDS[index];
                this.sprite(
                    6,
                    x + Math.trunc((dx * phase) / 128),
                    y + Math.trunc((dy * phase) / 128),
                    index,
                );
            }
        if (input.pointer) {
            const tribe = tribeAtMapPoint(input.pointer.x, input.pointer.y);
            this.write(MAP_LABELS[tribe], 130 + MAP_LABEL_X[tribe], 183);
        }
        if (this.age > 50) this.cursor(input, { yOffset: 0 });
        return this.surface;
    }
}
