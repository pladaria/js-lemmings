import { TribesScene, within } from "./scene.mjs";

const PRACTICE_TRIBES = [10, 6, 4, 8];

/** PRACTICE.GAL offers fifty skills and four original practice maps, with no campaign progress. */
export class TribesPracticeScene extends TribesScene {
    constructor(art, text) {
        super(art, text, { fadeDelay: 25 });
        this.skills = Array(8).fill(-1);
        this.slot = 0;
        this.chooseTribe = false;
    }

    handleInput(input) {
        if (input.escape) return { screen: "menu" };
        const point = input.pointer;
        if (!input.leftPressed || !point) return null;
        if (this.chooseTribe) {
            for (let index = 0; index < 4; index++)
                if (within(point, 8 + index * 80, 167, 72 + index * 80, 199)) {
                    this.accept(
                        {
                            screen: "practice-game",
                            tribe: PRACTICE_TRIBES[index],
                            skills: this.skills.map((skill) => skill + 1),
                        },
                        1,
                    );
                    break;
                }
        } else if (point.y < 125) {
            const skill = Math.floor(point.x / 32) + Math.floor(point.y / 25) * 10;
            if (skill < 0 || skill >= 50 || this.skills.includes(skill)) return null;
            const empty = this.skills[0] === -1;
            this.skills[this.slot] = skill;
            if (this.slot < 7) this.slot++;
            if (empty) this.slot = 1;
        } else if (this.skills[0] !== -1 && within(point, 96, 183, 226, 199))
            this.chooseTribe = true;
        else if (within(point, 32, 156, 288, 181)) {
            const slot = Math.floor(point.x / 32) - 1;
            if (slot < 8 && this.skills[slot] !== -1) this.slot = slot;
        }
        return null;
    }

    draw(input = {}) {
        this.background();
        for (let skill = 0; skill < 50; skill++)
            this.sprite(3, (skill % 10) * 32, Math.floor(skill / 10) * 25, skill);
        if (input.pointer?.y < 125) {
            const skill = Math.floor(input.pointer.x / 32) + Math.floor(input.pointer.y / 25) * 10;
            this.sprite(5, 71, 127);
            this.box(skill + 4, 0, 127, 319);
        } else if (!this.chooseTribe) this.sprite(5, 71, 127);
        if (this.chooseTribe) {
            this.sprite(9, -2, 152);
            for (let index = 0; index < 4; index++) {
                this.sprite(7, 8 + index * 80, 167);
                this.box(54 + index, 8 + index * 80, 172, 64);
            }
            this.box(3, 0, 154, 320);
        } else {
            this.write(1, 66, 141);
            for (let slot = 0; slot < 8; slot++) {
                const x = 32 + slot * 32;
                this.sprite(4, x, 156);
                if (this.skills[slot] !== -1) this.sprite(3, x, 156, this.skills[slot]);
            }
            this.sprite(6, this.slot * 32 + 32, 155, this.age % 12);
            if (this.skills[0] !== -1) {
                this.sprite(8, 79, 183);
                this.box(2, 0, 183, 319);
            }
        }
        this.cursor(input);
        return this.surface;
    }
}
