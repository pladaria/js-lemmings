import { COLLISION_CELL_HEIGHT, COLLISION_CELL_WIDTH, CollisionProbe } from "../collision.mjs";
import { LemmingPose as Pose, LemmingState as State } from "../lemming-states.mjs";

const lowestRegion = ({ occupancy }) => (occupancy ? 32 - Math.clz32(occupancy & -occupancy) : 0);
const HEADROOM_HEIGHT = 9;
const OBSTRUCTION_FIELDS = 0x08200088;

function obstructed(collisions, x, y) {
    if (
        x < 0 ||
        y < 0 ||
        x >= collisions.width * COLLISION_CELL_WIDTH ||
        y >= collisions.height * COLLISION_CELL_HEIGHT
    )
        return false;
    for (let row = 0; row < HEADROOM_HEIGHT; row++)
        if (collisions.at(x, y + row * COLLISION_CELL_HEIGHT) & OBSTRUCTION_FIELDS) return true;
    return false;
}

/** Ceiling grip height, forward clearance and crumbling contact retain separate probes. */
export function chooseShimmyMotion(lemming, collisions) {
    const result = { state: lemming.state, depth: lemming.fall.probeDepth, supportContact: false };
    const { x, y } = lemming.origin;
    const support = (x, y) => collisions.probeColumn(x, y, CollisionProbe.FALLING_SUPPORT);
    if (lemming.motion.pose === Pose.SHIMMY_BEGIN || lemming.motion.pose === Pose.SHIMMY_STEP) {
        const ahead = x + lemming.direction * COLLISION_CELL_WIDTH;
        result.depth = lowestRegion(support(ahead, y - 24));
        if (obstructed(collisions, ahead, y - 16)) return { ...result, state: State.FALLING };
        if (result.depth !== 1) return { ...result, state: State.FALLING };
        const contact = collisions.probeColumn(x, y - 18, CollisionProbe.SUPPORT_CONTACT);
        result.depth = contact.occupancy ? 32 - Math.clz32(contact.occupancy) : 0;
        result.supportContact = result.depth === 4;
        return result;
    }
    result.depth = lowestRegion(support(x, y - 22));
    if (!result.depth) {
        result.depth = lowestRegion(support(x, y - 24));
        if (result.depth === 4) result.state = State.SHIMMYING;
    } else if (result.depth !== 1) {
        result.depth--;
        result.state = State.SHIMMYING;
    }
    return result;
}
