import { TOOL_DIRECTIONS } from "../tool-selection.mjs";

export const ReplayCommand = Object.freeze({
    TOOLBAR: "toolbar",
    ACTOR_ACTION: "actor-action",
    WORLD_CLICK: "world-click",
    CYCLE_NEAR_POINTER: "cycle-near-pointer",
    SPAWN_LEMMING: "spawn-lemming",
    REMOVE_SELECTED: "remove-selected",
    DIRECTION: "direction",
    KEY: "key",
    CYCLE_TOOLS: "cycle-tools",
    TUTORIAL_TEXT: "tutorial-text",
    POPULATION: "population",
});

// Only the resource boundary knows the DOS record tags and actor record stride.
const ACTOR_RECORD_BYTES = 208;
const positionCommands = new Map([
    [1, ReplayCommand.TOOLBAR],
    [3, ReplayCommand.WORLD_CLICK],
    [5, ReplayCommand.CYCLE_NEAR_POINTER],
    [6, ReplayCommand.SPAWN_LEMMING],
    [7, ReplayCommand.REMOVE_SELECTED],
    [10, ReplayCommand.CYCLE_TOOLS],
]);

/** Resident 2a14 and overlay 2:1af1 decode actions, not CPU instructions. */
export function decodeReplayCommand(argument, command) {
    const tag = command >>> 12,
        detail = command & 4095;
    if (positionCommands.has(tag))
        return { type: positionCommands.get(tag), x: argument, y: detail };
    if (tag === 2) {
        if (argument % ACTOR_RECORD_BYTES || detail < 1 || detail > 5)
            throw new RangeError("Invalid Chronicles replay actor action");
        return {
            type: ReplayCommand.ACTOR_ACTION,
            actorId: argument / ACTOR_RECORD_BYTES,
            action: detail,
        };
    }
    if (tag === 8) {
        const mask = argument & 255,
            direction = Math.log2(mask);
        if ((mask && !Number.isInteger(direction)) || argument >>> 8 > 1 || detail)
            throw new RangeError("Invalid Chronicles replay direction");
        return {
            type: ReplayCommand.DIRECTION,
            direction: mask ? TOOL_DIRECTIONS[direction] : null,
            preserveFacing: Boolean(argument >>> 8),
        };
    }
    if (tag === 9 || tag === 11) {
        if (detail) throw new RangeError("Invalid Chronicles replay key");
        return {
            type: tag === 9 ? ReplayCommand.KEY : ReplayCommand.TUTORIAL_TEXT,
            scanCode: argument,
        };
    }
    if (tag === 12) {
        if (detail || argument > 255)
            throw new RangeError("Invalid Chronicles replay population command");
        // Original 1aa7 updates both unreleased population and the result comparison baseline.
        return { type: ReplayCommand.POPULATION, count: argument };
    }
    throw new RangeError(`Unsupported Chronicles replay command ${tag}`);
}

/** Kept at the file boundary so saved browser replays can also export the original REP format. */
export function encodeReplayCommand(event) {
    let argument, command;
    for (const [tag, type] of positionCommands) {
        if (event.type !== type) continue;
        argument = event.x;
        command = tag * 4096 + event.y;
        if (!Number.isInteger(event.y) || event.y < 0 || event.y > 4095)
            throw new RangeError("Invalid Chronicles replay coordinate");
    }
    if (event.type === ReplayCommand.ACTOR_ACTION) {
        argument = event.actorId * ACTOR_RECORD_BYTES;
        command = 2 * 4096 + event.action;
    } else if (event.type === ReplayCommand.DIRECTION) {
        const index = event.direction === null ? -1 : TOOL_DIRECTIONS.indexOf(event.direction);
        if (index < 0 && event.direction !== null)
            throw new RangeError("Invalid Chronicles replay direction");
        argument = (index < 0 ? 0 : 2 ** index) + (event.preserveFacing ? 256 : 0);
        command = 8 * 4096;
    } else if (event.type === ReplayCommand.KEY || event.type === ReplayCommand.TUTORIAL_TEXT) {
        argument = event.scanCode;
        command = (event.type === ReplayCommand.KEY ? 9 : 11) * 4096;
    } else if (event.type === ReplayCommand.POPULATION) {
        argument = event.count;
        command = 12 * 4096;
    }
    if (
        !Number.isInteger(argument) ||
        argument < 0 ||
        argument > 65535 ||
        !Number.isInteger(command) ||
        command < 0 ||
        command > 65535
    )
        throw new RangeError("Invalid Chronicles replay command");
    const canonical = decodeReplayCommand(argument, command);
    for (const [key, value] of Object.entries(canonical))
        if (event[key] !== value) throw new RangeError("Invalid Chronicles replay command fields");
    return [argument, command];
}
