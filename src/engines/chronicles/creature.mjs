import { CreatureSound } from "./audio/cues.mjs";
import { advanceBurrower } from "./creatures/burrower.mjs";
import { advanceShadow } from "./creatures/shadow.mjs";
import { advanceWeasel } from "./creatures/weasel.mjs";
import { ChroniclesCreatureMotion } from "./creature-motion.mjs";
import { CreatureKind as Kind, CreaturePose as Pose } from "./creature-states.mjs";
import { advanceHypnotist } from "./creatures/hypnotist.mjs";

const initialPoses = new Map([
    [Kind.HYPNOTIST, [Pose.HYPNOTIST_RIGHT, Pose.HYPNOTIST_LEFT]],
    [Kind.BURROWER, [Pose.BURROWER_RIGHT, Pose.BURROWER_LEFT]],
    [Kind.WEASEL, [Pose.WEASEL_RIGHT, Pose.WEASEL_LEFT]],
    [Kind.SHADOW, [Pose.SHADOW_RIGHT, Pose.SHADOW_LEFT]],
]);
const deathPoses = new Map([
    [4, [Pose.HYPNOTIST_DEATH, Pose.HYPNOTIST_DEATH]],
    [5, [Pose.BURROWER_DEATH, Pose.BURROWER_DEATH]],
    [6, [Pose.WEASEL_DEATH, Pose.WEASEL_DEATH]],
    [7, [Pose.SHADOW_DEATH_RIGHT, Pose.SHADOW_DEATH_LEFT]],
]);

/** Overlay 2:8c70, 8ab1: native enemies retain their own motion and targeting state. */
export class ChroniclesCreature {
    constructor(id, kind, x, y, direction, motions) {
        const initial = initialPoses.get(kind);
        if (!initial) throw new RangeError(`Unknown Chronicles creature kind: ${kind}`);
        this.id = id;
        this.kind = kind;
        this.direction = direction;
        this.pose = initial[direction > 0 ? 0 : 1];
        this.motion = new ChroniclesCreatureMotion(x, y);
        const clip = motions.pose(this.pose);
        this.motion.originY = y + clip.height - 2;
        this.motion.y = this.motion.originY;
        this.spawnY = this.motion.originY;
        this.targetY = 0;
        this.burrowRemaining = 0;
        this.targetDirection = 0;
        this.target = null;
        this.victim = null;
        this.removed = false;
        this.motion.append(clip);
        this.frame = this.motion.peek();
    }

    get origin() {
        return { x: this.motion.originX, y: this.motion.originY };
    }

    hit(sound) {
        if (this.pose === Pose.HIT || this.pose === Pose.FINISH) return false;
        this.pose = Pose.HIT;
        this.motion.remaining = 0;
        sound?.(CreatureSound.HIT);
        return true;
    }

    dismiss() {
        this.pose = Pose.FINISH;
        this.motion.remaining = 0;
    }

    update(world, motions) {
        if (this.removed) return;
        if (this.motion.remaining) {
            this.frame = this.motion.advance();
            return;
        }
        this.motion.commit();
        if (this.kind === Kind.HYPNOTIST) advanceHypnotist(this, world);
        else if (this.kind === Kind.WEASEL) advanceWeasel(this, world);
        else if (this.kind === Kind.SHADOW) advanceShadow(this, world);
        else if (this.kind === Kind.BURROWER) advanceBurrower(this, world);
        const { x, y, width, height } = this.motion;
        if (
            x > world.collisions.width * 8 ||
            x < -width ||
            y > world.collisions.height * 2 ||
            y < -height
        )
            this.pose = Pose.FINISH;
        if (this.pose === Pose.FINISH) {
            this.removed = true;
            return;
        }
        let next = this.pose;
        if (next === Pose.HIT) {
            next = deathPoses.get(this.motion.spriteBank)[this.direction > 0 ? 0 : 1];
            this.pose = Pose.FINISH;
        }
        this.motion.append(motions.pose(next));
        this.motion.peek();
        this.frame = this.motion.advance();
    }
}
