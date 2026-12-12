import { CollisionProbe, ProbeStatus } from "../collision.mjs";
import { LemmingPose as Pose } from "../lemming-states.mjs";
import { ToolKind } from "../tools.mjs";

const clear = ({ status }) => status === ProbeStatus.CLEAR;

/** Overlay 2:d314. Water contact, shore clearance and tool availability at a clip boundary. */
export function chooseWaterMotion(lemming, collisions) {
    const { x, y } = lemming.origin;
    const previous = lemming.motion.pose;
    const swimmer = lemming.carriedTool?.kind === ToolKind.SWIM;
    let direction = lemming.direction;
    let onSurface = lemming.water.onSurface;
    let clearPickupReference = false;
    let discardTool = false;
    let frontBlocked = false;
    let pose;
    const obstructed = (x, y) =>
        !clear(collisions.probeColumn(x, y, CollisionProbe.SWIMMING_OBSTRUCTION));

    // On entry, a swimmer can turn repeatedly while choosing which bank has headroom.
    while (previous === Pose.WATER_ENTRY) {
        const rear = x - direction * 8;
        const front = x + direction * 8;
        const rearFeet = obstructed(rear, y - 6);
        const rearChest = obstructed(rear, y - 14);
        frontBlocked = obstructed(front, y - 6);
        if (!rearFeet || !frontBlocked) {
            onSurface = true;
            break;
        }
        onSurface = false;
        const frontChest = obstructed(front, y - 14);
        if ((frontChest && rearChest) || !swimmer) {
            discardTool = true;
            pose = Pose.DROWN;
            break;
        }
        if (frontChest && !rearChest) {
            direction = -direction;
            clearPickupReference = true;
            continue;
        }
        const frontHead = obstructed(front, y - 22);
        if (frontHead && !rearChest) {
            direction = -direction;
            clearPickupReference = true;
            continue;
        }
        pose = frontHead ? Pose.DROWN : Pose.WATER_RECOVERY;
        discardTool = frontHead;
        break;
    }

    if (pose === undefined) {
        const front = x + direction * 16;
        const support = collisions.probeColumn(front, y - 6, CollisionProbe.FALLING_SUPPORT);
        const frontChest = obstructed(front, y - 14);
        if (!lemming.carriedTool || (previous === Pose.WATER_ENTRY && !swimmer)) pose = Pose.DROWN;
        else if (clear(support) && onSurface) pose = Pose.SWIM;
        else {
            const innerChest = obstructed(front - direction * 8, y - 14);
            const frontHead = obstructed(front, y - 22);
            pose = innerChest || frontChest || frontHead ? Pose.SWIM_TURN : Pose.CLIMB_OUT;
        }
    }

    if (
        (pose === Pose.DROWN || pose === Pose.CLIMB_OUT) &&
        previous !== Pose.CLIMB_OUT &&
        previous !== Pose.WATER_RECOVERY &&
        previous !== Pose.SWIM_TURN &&
        frontBlocked &&
        onSurface
    ) {
        direction = -direction;
        clearPickupReference = true;
    }
    return { pose, direction, onSurface, discardTool, clearPickupReference };
}
