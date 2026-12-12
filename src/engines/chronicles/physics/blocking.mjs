import { CollisionProbe, ProbeStatus } from "../collision.mjs";
import { LemmingPose as Pose, LemmingState as State } from "../lemming-states.mjs";

const highestRegion = ({ occupancy }) => (occupancy ? 32 - Math.clz32(occupancy) : 0);

/** Overlay 2:8424, after contact processing. Its final column differs by facing direction. */
export function canStartBlocking(lemming, collisions) {
    if (lemming.state === State.TRIGGERED || lemming.state === State.BLOCKING) return false;
    const { x, y } = lemming.origin;
    const rear = x - lemming.direction * 8;
    const positions = [
        [x, y - 14],
        [rear, y - 14],
        [rear, y - 6],
        lemming.direction > 0 ? [x, y - 6] : [rear, y - 14],
    ];
    return positions.every(
        ([x, y]) =>
            collisions.probeColumn(x, y, CollisionProbe.STEP_OBSTRUCTION).status ===
            ProbeStatus.CLEAR,
    );
}

/** Overlay 2:d5d7. A blocker tests each foot independently and balances on the supported side. */
export function chooseBlockingMotion(lemming, collisions, { starting = false } = {}) {
    const { x, y } = lemming.origin;
    const turning = lemming.motion.pose === Pose.BLOCK_TURN;
    let phase = lemming.motion.phase;
    const firstIsRight = turning ? !phase : lemming.direction > 0;
    const contacts = [];
    const probe = (position) => {
        const contact = collisions.probeColumn(position, y + 2, CollisionProbe.SUPPORT_CONTACT);
        if (highestRegion(contact) === 4) contacts.push({ x: position, y: y + 2 });
        return highestRegion(collisions.probeColumn(position, y + 2, CollisionProbe.SOLID_SUPPORT));
    };
    const first = probe(x);
    let secondX = x;
    if (lemming.motion.pose === Pose.BEGIN_BLOCK || lemming.motion.pose === Pose.BLOCK)
        secondX -= lemming.direction * 8;
    else if (turning) secondX += phase ? 8 : -8;
    const second = probe(secondX);
    const left = firstIsRight ? second : first;
    const right = firstIsRight ? first : second;
    let state = lemming.state;
    let pose = starting ? Pose.BEGIN_BLOCK : Pose.BLOCK;
    if (!starting) {
        if ((left === 4) !== (right === 4)) {
            pose = Pose.BLOCK_TURN;
            phase = left === 4;
        } else if (left !== 4 && right !== 4) state = State.WALKING;
    }
    return { state, pose, phase, depth: second, supportContacts: contacts };
}
