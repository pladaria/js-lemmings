import { CollisionField } from "./collision.mjs";
import { ObjectFlags } from "./objects.mjs";
import { LemmingCommand, LemmingState, MotionCategory } from "./lemming-states.mjs";

export const EXIT_CONTACT = 1;
const supportedCategories = new Set([
    MotionCategory.WALKING,
    MotionCategory.TOOL_ACTION,
    MotionCategory.RESTING,
]);

/** Original c6f2/3b52/3aa8: contact cells belong to one placed object instance. */
export class ChroniclesObjectContacts {
    constructor(collisions, objects, playEffect = () => {}) {
        this.collisions = collisions;
        this.objects = objects;
        this.playEffect = playEffect;
    }

    at(x, y) {
        const fields = this.collisions.at(x, y);
        if (!(fields & CollisionField.CONTACT)) return null;
        return this.objects.get((fields & CollisionField.OBJECT_REFERENCE) >>> 8) ?? null;
    }

    /** One-column objects settle walkers first; two-column objects require both feet. */
    process(actor) {
        if (!supportedCategories.has(actor.motion.category)) return;
        const { x, y } = actor.origin;
        const object = this.at(x, y);
        if (!object) return;
        const walking = actor.motion.category === MotionCategory.WALKING;
        if (object.definition.widthCells & 1) {
            if (walking) {
                actor.command = LemmingCommand.SETTLE_FOR_PICKUP;
                return;
            }
        } else if (!walking || this.at(x - actor.direction * 8, y) !== object) return;
        const kind = this.activate(object);
        if (kind) {
            actor.state = LemmingState.TRIGGERED;
            actor.contactKind = kind;
            actor.rescued = kind === EXIT_CONTACT;
        } else if (walking && actor.command === LemmingCommand.BLOCK)
            actor.state = LemmingState.BLOCKING;
    }

    activate(object) {
        if (!(object.definition.flags & ObjectFlags.TRIGGERED_ANIMATION)) return 0;
        if (object.active && object.loopLimit < 2) return 0;
        object.activate();
        const kind = object.definition.flags & 255;
        if (kind === EXIT_CONTACT) this.playEffect(9);
        return kind;
    }

    /** Exit walking waits for the door's one-shot animation to finish. */
    canEnterExit(actor) {
        const { x, y } = actor.origin;
        const object = this.at(x, y);
        return Boolean(object && !object.remainingLoops);
    }
}
