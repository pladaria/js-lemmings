import { drawIndexedSprite } from "./world.mjs";

const REPLAY_FRAMES = [6, 7];
const LEARNER_FRAME = 8;
export const CHRONICLES_BADGE_BLINK_RETRACES = 10;
const SHOW_DELAY_RETRACES = 2;

/** The fixed R/L badge is serviced by VGA retraces, independently of simulation speed. */
export class ChroniclesStatusBadge {
    constructor(
        pictures,
        { animation = { remainingRetraces: CHRONICLES_BADGE_BLINK_RETRACES } } = {},
    ) {
        this.pictures = pictures;
        this.animation = animation;
        this.imageIndex = REPLAY_FRAMES[0];
        this.enabled = false;
        this.visible = false;
        this.warmup = 0;
    }

    retrace({ playing, learner }) {
        if (!playing && !learner) {
            this.enabled = false;
            this.visible = false;
            return;
        }
        if (!this.enabled) {
            this.enabled = true;
            this.warmup = SHOW_DELAY_RETRACES;
        }
        if (playing) {
            if (--this.animation.remainingRetraces === 0) {
                this.animation.remainingRetraces = CHRONICLES_BADGE_BLINK_RETRACES;
                this.imageIndex =
                    this.imageIndex === REPLAY_FRAMES[0] ? REPLAY_FRAMES[1] : REPLAY_FRAMES[0];
            }
        } else this.imageIndex = LEARNER_FRAME;
        this.visible = this.warmup === 0;
        this.warmup = Math.max(0, this.warmup - 1);
    }

    render(target) {
        if (this.visible) drawIndexedSprite(target, this.pictures[this.imageIndex], 300, 2);
    }
}
