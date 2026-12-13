import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesLemming } from "../src/engines/chronicles/lemming.mjs";
import { ChroniclesToolSelection } from "../src/engines/chronicles/tool-selection.mjs";
import { queueToolbarAction, ActionRequest } from "../src/engines/chronicles/input/actions.mjs";
import { LemmingCommand, LemmingState } from "../src/engines/chronicles/lemming-states.mjs";
const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-input-actions.json", import.meta.url)),
);
const states = new Map([
    [2, LemmingState.WALKING],
    [3, LemmingState.BLOCKING],
    [4, LemmingState.DYING],
    [10, LemmingState.TRIGGERED],
]);
const commands = new Map([
    [0, null],
    [69, LemmingCommand.TURN],
    [116, LemmingCommand.SHIMMY],
]);
const requests = [
    0,
    ActionRequest.TURN,
    ActionRequest.BLOCK,
    ActionRequest.JUMP,
    ActionRequest.USE,
    ActionRequest.DROP,
];

test("4,020 input permissions preserve original pose masks and tool-selection ownership", () => {
    for (const [input, expected] of reference.cases) {
        const [pose, action, state, request, command, pending, hypnosis] = input;
        const actor = new ChroniclesLemming(1, 0, 0, { pose, state: states.get(state) });
        actor.nextPose = request;
        actor.command = commands.get(command);
        actor.hypnosisTimer = hypnosis;
        const selection = new ChroniclesToolSelection();
        if (pending) selection.pendingActor = { id: 2 };
        const accepted = queueToolbarAction(actor, action, selection);
        assert.deepEqual(
            [
                Number(accepted),
                Number(selection.pendingActor !== null),
                selection.pendingActor === actor ? 0x100 : selection.pendingActor ? 0x200 : 0,
            ],
            expected,
            JSON.stringify(input),
        );
        assert.equal(actor.nextPose, accepted ? requests[action] : request);
    }
});
