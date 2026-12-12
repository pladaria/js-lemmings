import { POSE_ACTION_MASKS } from "./action-masks.mjs";
import { ToolbarAction, ActionRequest } from "./action-types.mjs";
export { ActionRequest } from "./action-types.mjs";
import { LemmingCommand, LemmingPose, LemmingState } from "../lemming-states.mjs";

const requests = new Map([
    [ToolbarAction.TURN, ActionRequest.TURN],
    [ToolbarAction.BLOCK, ActionRequest.BLOCK],
    [ToolbarAction.JUMP, ActionRequest.JUMP],
    [ToolbarAction.USE, ActionRequest.USE],
    [ToolbarAction.DROP, ActionRequest.DROP],
]);
const commands = new Map([
    [ActionRequest.TURN, LemmingCommand.TURN],
    [ActionRequest.BLOCK, LemmingCommand.BLOCK],
    [ActionRequest.JUMP, LemmingCommand.JUMP],
    [ActionRequest.USE, LemmingCommand.USE_TOOL],
    [ActionRequest.DROP, LemmingCommand.DROP_TOOL],
]);

/** Original 86f8 permission rules and 1a6a assignment, before the next actor update. */
export function queueToolbarAction(actor, action, selection, playEffect = null) {
    if (!requests.has(action)) throw new RangeError("Invalid Chronicles action");
    playEffect?.(4);
    const ready =
        actor.nextPose === LemmingPose.DROP_FINISH ||
        actor.command === LemmingCommand.SHIMMY ||
        (!actor.nextPose && !actor.command && !selection.pendingActor && !actor.hypnosisTimer);
    if (!ready || !(POSE_ACTION_MASKS[actor.motion.pose] & (1 << (action - 1)))) return false;
    if (action === ToolbarAction.USE && actor.state !== LemmingState.BLOCKING)
        selection.pendingActor = actor;
    actor.nextPose = requests.get(action);
    return true;
}

/** The actor consumes the input request when its current motion reaches a boundary. */
export function consumeActionRequest(actor) {
    const command = commands.get(actor.nextPose);
    if (!command) return;
    actor.command = command;
    actor.nextPose = LemmingPose.NONE;
}
