import { IndexedSurface } from "../graphics/indexed-surface.mjs";
import cinematics from "../../../games/lemmings-2/cinematics.generated.mjs";

const INTRO_SEQUENCE = [
    { name: "intro", background: "nightvil" },
    { name: "waking", background: "cosyroom" },
    { name: "dayvill", background: "vilscene" },
    { name: "talisman", background: null },
    { name: "catast", background: null },
    { name: "middle", background: "cosyroom" },
    { name: "talis2", background: "black" },
    { name: "endscene", background: "cosyroom" },
];

/** Fixed intro artwork poses are animation data. Gameplay and interactive menus remain native rules. */
export class TribesIntroScene {
    static async load(resources, text, audio, { mono = false } = {}) {
        const recordings = mono ? cinematics.monochrome : cinematics.color;
        const art = await Promise.all(
            INTRO_SEQUENCE.map(({ name, background }) =>
                resources.scenes.load(recordings[name].bank, {
                    directory: "introdat",
                    backgrounds: "introdat/bckgrnds",
                    background,
                }),
            ),
        );
        return new TribesIntroScene(art, text, audio, recordings);
    }

    constructor(art, text, audio, recordings = cinematics.color) {
        this.art = art;
        this.text = text;
        this.audio = audio;
        this.recordings = recordings;
        this.surface = new IndexedSurface();
        this.background = new IndexedSurface();
        this.interval = 1;
        this.chapter = -1;
        this.nextChapter();
    }

    nextChapter() {
        if (++this.chapter === INTRO_SEQUENCE.length) return false;
        const { name } = INTRO_SEQUENCE[this.chapter];
        this.data = this.recordings[name];
        this.frame = 0;
        const art = this.art[this.chapter];
        if (art.background) this.background.draw(art.background, 0, 0);
        this.palettes = this.data.palettes.map((encoded) =>
            Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0)),
        );
        this.presentFrame();
        return true;
    }

    /** A recorded frame contains duration, displayed poses, permanent paint, palette and sound cues. */
    presentFrame() {
        const [duration, poses, paint, palette, restore, cues] = this.data.frames[this.frame];
        this.remaining = duration;
        for (const pose of paint) this.drawPose(this.background, this.data.poses[pose]);
        if (restore || this.frame === 0) this.surface.draw(this.background, 0, 0);
        for (const pose of poses) this.drawPose(this.surface, this.data.poses[pose]);
        this.palette = this.palettes[palette];
        for (const cue of cues) this.audio.playIntroEffect(cue);
    }

    drawPose(surface, pose) {
        const art = this.art[this.chapter];
        if (pose[0] === "sprite") {
            const [, animation, frame, x, y, colorOffset, clip] = pose;
            surface.drawFrame(art.sprites.animations[animation][frame], x, y, {
                colorOffset,
                clip,
            });
        } else {
            const [, index, x, y, boxX, boxY, width, align, colorOffset] = pose;
            this.text.drawBox(surface, art.texts[index], x + boxX, y + boxY, width, {
                align,
                colorOffset,
            });
        }
    }

    step(input = {}) {
        if (input.escape) return { screen: "menu" };
        if (--this.remaining > 0) return null;
        if (++this.frame < this.data.frames.length) this.presentFrame();
        else if (!this.nextChapter()) return { screen: "menu" };
        return null;
    }

    draw() {
        return this.surface;
    }
}
