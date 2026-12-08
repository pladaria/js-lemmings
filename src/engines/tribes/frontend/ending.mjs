import { IndexedSurface } from "../graphics/indexed-surface.mjs";
import { TribesScene } from "./scene.mjs";

const CREDIT_PAGES = [
    [
        [[1, 40]],
        [
            [2, 0],
            [3, 44],
            [4, 112],
        ],
        [
            [5, 0],
            [6, 86],
            [7, 138],
        ],
        [
            [8, 0],
            [9, 95],
        ],
        [
            [10, 0],
            [11, 75],
            [12, 139],
        ],
    ],
    [
        [
            [13, 30],
            [14, 110],
        ],
        [
            [15, 20],
            [16, 60],
        ],
        [
            [17, 20],
            [18, 145],
        ],
        [
            [19, 0],
            [20, 40],
            [21, 100],
            [22, 136],
        ],
    ],
    [
        [
            [23, 0],
            [24, 30],
            [25, 96],
        ],
        [
            [26, 0],
            [27, 35],
        ],
        [[28, 20]],
        [
            [29, 0],
            [30, 50],
            [31, 125],
        ],
    ],
    [
        [
            [32, 0],
            [33, 60],
            [34, 94],
            [35, 140],
        ],
        [
            [36, 20],
            [37, 96],
            [38, 140],
        ],
        [
            [39, 0],
            [40, 50],
            [41, 100],
            [42, 150],
        ],
        [[43, 70]],
    ],
];

/** END1..END5.GAL: the five original backgrounds and click-through credit pages. */
export class TribesCreditsScene extends TribesScene {
    constructor(art, text, chapter) {
        super(art, text);
        this.chapter = chapter;
        this.page = 0;
        this.pageAge = 0;
    }

    handleInput(input) {
        if (input.escape)
            return { screen: this.chapter < 4 ? `credits-${this.chapter + 1}` : "menu" };
        this.pageAge++;
        if (this.chapter === 4) {
            if (this.pageAge >= 330 && input.leftHeld) return { screen: "menu" };
        } else if (this.pageAge > 8 && input.leftHeld) {
            this.pageAge = 0;
            if (++this.page === CREDIT_PAGES[this.chapter].length)
                return { screen: `credits-${this.chapter + 1}` };
        }
        return null;
    }

    draw() {
        this.background();
        if (this.chapter < 4) {
            for (const [index, y] of CREDIT_PAGES[this.chapter][this.page])
                this.box(index, 160, y, 160);
            this.box(0, 160, 187, 160, { align: "center", colorOffset: 254 });
        } else if (this.pageAge < 200) this.box(44, 160, 90, 160);
        else {
            this.box(45, 160, 90, 160);
            const phase = this.pageAge - 200;
            this.sprite(0, 5, 150, Math.min(11, Math.floor(phase / 5)));
            const fall = Math.min(16, Math.floor(phase / 4));
            this.sprite(1, 25, -30 + (fall * (fall + 1)) / 2);
        }
        return this.surface;
    }
}

/** TOUGH.GAL is the alternate ending when at least one talisman/survivor condition fails. */
export class TribesToughScene extends TribesScene {
    handleInput(input) {
        return input.escape || (this.age > 8 && input.leftHeld) ? { screen: "menu" } : null;
    }

    draw() {
        this.background();
        for (const [index, y] of [
            [0, 21],
            [1, 57],
            [2, 117],
        ])
            this.box(index, 10, y, 300);
        this.box(4, 10, 187, 300, { align: "center", colorOffset: 254 });
        return this.surface;
    }
}

/** VGA:4afb plays the 100 ARK.ANM frames at one frame per four retraces, then holds seventy. */
export class TribesArkScene {
    constructor(animation) {
        this.animation = animation;
        this.surface = new IndexedSurface();
        this.palette = new Uint8Array(768);
        this.surface.draw(animation.next(), 0, 0);
        this.age = 0;
        this.frame = 1;
        this.interval = 1;
    }
    step() {
        this.age++;
        // VGA:4b9f finishes its palette loop without waiting for another retrace.
        if (this.age === 4) this.palette.set(this.animation.palette);
        if (this.age >= 8 && this.age <= 400 && this.age % 4 === 0) {
            const image = this.animation.next();
            if (image) {
                this.surface.draw(image, 0, 0);
                this.frame++;
            }
        }
        return this.age >= 470 ? { screen: "credits-0" } : null;
    }
    draw() {
        return this.surface;
    }
}
