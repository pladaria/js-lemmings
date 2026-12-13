import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesMotions } from "../src/engines/chronicles/assets/motions.mjs";
import { ChroniclesCollisionMap } from "../src/engines/chronicles/collision.mjs";
import { ChroniclesLemming } from "../src/engines/chronicles/lemming.mjs";
import { ChroniclesInventory } from "../src/engines/chronicles/inventory.mjs";
import { ChroniclesClock } from "../src/engines/chronicles/clock.mjs";
import { ChroniclesRegionUpdates } from "../src/engines/chronicles/region-updates.mjs";
import {
    LemmingCommand,
    LemmingPose,
    LemmingState,
    MotionCategory,
} from "../src/engines/chronicles/lemming-states.mjs";
import { ChroniclesToolStack, ToolKind } from "../src/engines/chronicles/tools.mjs";
import { DiggingSlope } from "../src/engines/chronicles/physics/digging.mjs";
import { ConstructionSlope } from "../src/engines/chronicles/physics/building.mjs";
import {
    ChroniclesToolSelection,
    TOOL_DIRECTIONS,
} from "../src/engines/chronicles/tool-selection.mjs";

const suites = [
    ["creature reactions", "chronicles-reactions-controller.json", 31446],
    ["ground and umbrella", "chronicles-controller.json", 67872],
    ["water", "chronicles-water-controller.json", 37264],
    ["pickup", "chronicles-pickup-controller.json", 54080],
    ["blocker", "chronicles-blocker-controller.json", 20160],
    ["construction", "chronicles-builder-controller.json", 21458],
    ["tool selection", "chronicles-tool-selection.json", 172800],
    ["digging", "chronicles-digging-controller.json", 33536],
    ["spade selection", "chronicles-spade-selection.json", 241920],
    ["drop", "chronicles-drop-controller.json", 60480],
    ["climbing", "chronicles-climbing-controller.json", 69120],
    ["shimmy", "chronicles-shimmy-controller.json", 109747],
    ["umbrella use", "chronicles-umbrella-use-controller.json", 18668],
    ["clock use", "chronicles-clock-use-controller.json", 18100],
    ["swim use", "chronicles-swim-use-controller.json", 21032],
    ["turn", "chronicles-turn-controller.json", 61680],
    ["jump", "chronicles-jump-controller.json", 37865],
    ["attack", "chronicles-attack-controller.json", 18100],
    ["bomb use", "chronicles-bomb-use-controller.json", 18200],
    ["grenade use", "chronicles-grenade-use-controller.json", 18100],
];
const actorActions = [
    ["climbing", ToolKind.SUCKER, LemmingCommand.USE_TOOL],
    ["shimmy", ToolKind.SHIMMY, LemmingCommand.USE_TOOL],
    ["attack", ToolKind.HADOKEN, LemmingCommand.USE_TOOL],
    ["bomb-use", ToolKind.BOMB, LemmingCommand.USE_TOOL],
    ["grenade-use", ToolKind.GRENADE, LemmingCommand.USE_TOOL],
    ["umbrella-use", ToolKind.UMBRELLA, LemmingCommand.USE_TOOL],
    ["clock-use", ToolKind.CLOCK, LemmingCommand.USE_TOOL],
    ["swim-use", ToolKind.SWIM, LemmingCommand.USE_TOOL],
    ["jump", null, LemmingCommand.JUMP],
    ["turn", ToolKind.HADOKEN, LemmingCommand.TURN],
    ["reaction", null, null],
];
const constructionSlopes = new Map([
    [6, ConstructionSlope.UPWARD],
    [11, ConstructionSlope.VERTICAL],
    [12, ConstructionSlope.LEVEL],
    [13, ConstructionSlope.DOWNWARD],
]);
const diggingSlopes = new Map([
    [14, DiggingSlope.VERTICAL],
    [15, DiggingSlope.DOWNWARD],
    [16, DiggingSlope.UPWARD],
    [17, DiggingSlope.LEVEL],
]);
const motionBytes = await readFile(
    new URL("../assets/the-lemmings-chronicles/graphics/lemdata3.dat", import.meta.url),
);
const motions = new ChroniclesMotions(motionBytes);
const stateIds = {
    [LemmingState.FALLING]: 1,
    [LemmingState.WALKING]: 2,
    [LemmingState.BLOCKING]: 3,
    [LemmingState.DYING]: 4,
    [LemmingState.PLANTING_BOMB]: 7,
    [LemmingState.JUMPING]: 5,
    [LemmingState.CLIMBING]: 9,
    [LemmingState.SHIMMYING]: 21,
    [LemmingState.DIG_FALLING]: 18,
    [LemmingState.DIG_RECOVERY]: 19,
    [LemmingState.FLOATING]: 20,
    [LemmingState.IN_WATER]: 24,
    [LemmingState.GRABBED]: 22,
    [LemmingState.HYPNOTIZED]: 23,
    [LemmingState.HYPNOSIS_DEATH]: 25,
};

const commandIds = new Map([
    [null, 0],
    [LemmingCommand.USE_TOOL, 75],
    [LemmingCommand.DROP_TOOL, 70],
    [LemmingCommand.SHIMMY, 116],
    [LemmingCommand.PLANT_BOMB, 5],
    [LemmingCommand.THROW_GRENADE, 145],
    [LemmingCommand.TURN, 69],
    [LemmingCommand.JUMP, 49],
    [LemmingCommand.HADOKEN, 101],
    [LemmingCommand.CHOOSE_CONSTRUCTION, 7],
    [LemmingCommand.BUILD_UPWARD, 38],
    [LemmingCommand.BUILD_LEVEL, 81],
    [LemmingCommand.BUILD_DOWNWARD, 82],
    [LemmingCommand.BUILD_VERTICAL, 79],
    [LemmingCommand.CHOOSE_DIGGING, 99],
    [LemmingCommand.DIG_VERTICAL, 85],
    [LemmingCommand.DIG_UPWARD, 91],
    [LemmingCommand.DIG_LEVEL, 88],
    [LemmingCommand.DIG_DOWNWARD, 94],
    [LemmingCommand.BLOCK, 6],
    [LemmingCommand.SETTLE_FOR_PICKUP, 28],
    [LemmingCommand.TAKE_AHEAD, 46],
    [LemmingCommand.TAKE_HERE, 47],
]);

function snapshot(
    lemming,
    { pickup = null, clock = null, regionUpdates = null, toolSelection = null } = {},
) {
    const motion = lemming.motion;
    // Fixture layout is documented by snapshotFields; words retain the original signed positions.
    const values = [
        motion.x,
        motion.y,
        motion.pendingX,
        motion.pendingY,
        motion.originX,
        motion.originY,
        0,
        motion.height,
        (lemming.direction > 0 ? 1 : 0) |
            (motion.phase ? 2 : 0) |
            (lemming.fall.active ? 8 : 0) |
            (lemming.abilities.clinging ? 16 : 0) |
            (lemming.abilities.umbrella || lemming.water.onSurface ? 32 : 0),
        lemming.lastStepDepth,
        lemming.fall.probeDepth,
        lemming.fall.counter,
        motion.pose,
        motion.category,
        (lemming.state === LemmingState.CONSTRUCTING
            ? [...constructionSlopes].find(([, slope]) => slope === lemming.constructionSlope)[0]
            : lemming.state === LemmingState.DIGGING
              ? [...diggingSlopes].find(([, slope]) => slope === lemming.diggingSlope)[0]
              : stateIds[lemming.state]) | (lemming.outside ? 128 : 0),
        lemming.nextPose,
        commandIds.get(lemming.command),
        motion.remaining,
        lemming.frame?.sprite,
        Number(Boolean(lemming.carriedTool)),
        lemming.carriedTool?.quantity ?? 0,
    ];
    if (pickup)
        values.push(Number(Boolean(lemming.pendingPickup)), Number(pickup.reservedBy !== null));
    if (clock) values.push(clock.elapsed);
    if (regionUpdates) values.push(regionUpdates.pending.length);
    if (toolSelection) {
        const preview = TOOL_DIRECTIONS.indexOf(toolSelection.preview);
        const choice = TOOL_DIRECTIONS.indexOf(toolSelection.choice);
        values.push(
            Number(toolSelection.open),
            preview < 0 ? 0 : 1 << preview,
            choice < 0 ? 0 : toolSelection.applied ? choice + 1 : 1 << choice,
        );
    }
    return values;
}

for (const [description, file, expectedFrames] of suites) {
    const reference = JSON.parse(await readFile(new URL(`fixtures/${file}`, import.meta.url)));
    test(`Chronicles ${description}: ${expectedFrames} original DOS frames match`, () => {
        assert.equal(
            createHash("sha256").update(motionBytes).digest("hex"),
            reference.motionSha256,
        );
        let frames = 0;
        for (const scenario of reference.cases) {
            const collisions = new ChroniclesCollisionMap(reference.width, reference.height);
            for (const [left, top, width, height, fields] of scenario.rectangles)
                for (let y = top / 2; y < (top + height) / 2; y++)
                    for (let x = left / 8; x < (left + width) / 8; x++)
                        collisions.cells[y * collisions.width + x] = fields;
            const [actionName, actionTool, actionCommand] =
                actorActions.find(([name]) => scenario[name]) ?? [];
            const action = scenario[actionName];
            const effects = [];
            const secondary = [];
            const fires = [];
            let currentTick = 0;
            const world = {
                collisions,
                fireHadoken: (x, y, direction) =>
                    fires.push([currentTick, x, y, direction > 0 ? 1 : 0]),
                plantBomb: (x, y) => fires.push([currentTick, x, y]),
                throwGrenade: (x, y, direction) =>
                    fires.push([currentTick, x, y, direction > 0 ? 1 : 0]),
                addMotionEffect: (x, y, clip) => secondary.push([currentTick, x, y, clip.offset]),
                playEffect: (id) => effects.push([currentTick, id]),
                contactSupport: () => assert.fail("Unexpected support damage in this fixture"),
            };
            let pickup = null;
            let clock = null;
            let regionUpdates = null;
            let toolSelection = null;
            if (
                scenario.blocker ||
                scenario.construction ||
                scenario.digging ||
                scenario.toolSelection ||
                scenario.drop ||
                action
            ) {
                regionUpdates = new ChroniclesRegionUpdates(collisions, { unlimited: true });
                world.regionUpdates = regionUpdates;
                if (scenario.digging || action)
                    world.contactSupport = (x, y) => regionUpdates.contactSupport(x, y);
            }
            if (
                scenario.construction ||
                scenario.digging ||
                scenario.toolSelection ||
                scenario.drop ||
                actionName === "turn"
            )
                world.brickBlocks = [7, 8];
            if (scenario.pickup) {
                clock = new ChroniclesClock(270);
                world.rewindClockMinute = () => clock.rewindMinute();
                const inventory = new ChroniclesInventory({
                    onChange: ({ x, y }) => inventory.refreshCollisionColumn(collisions, x, y),
                });
                pickup = new ChroniclesToolStack(scenario.pickup.kind, scenario.pickup.quantity);
                const x = 320 + (scenario.pickup.ahead ? (scenario.right ? 8 : -8) : 0);
                inventory.place(pickup, x, 58);
                inventory.refreshCollisionColumn(collisions, x, 58);
                world.inventory = inventory;
            }
            const lemming = new ChroniclesLemming(1, 320, scenario.y, {
                direction: scenario.right ? 1 : -1,
                pose: scenario.resting ? LemmingPose.REST : LemmingPose.WALK,
            });
            let droppedTool = null;
            if (scenario.toolSelection || scenario.drop) {
                const initial = scenario.toolSelection ?? scenario.drop;
                const { starting, preview } = initial;
                if (starting === "resting") {
                    lemming.motion.pose = LemmingPose.REST;
                    lemming.motion.category = MotionCategory.RESTING;
                } else if (starting === "turning") lemming.motion.pose = LemmingPose.TURN;
                else if (starting === "blocking") {
                    lemming.state = LemmingState.BLOCKING;
                    lemming.motion.pose = LemmingPose.BLOCK;
                } else if (starting === "falling") {
                    lemming.state = LemmingState.FALLING;
                    lemming.motion.pose = LemmingPose.FALL;
                    lemming.motion.category = MotionCategory.FALLING;
                    lemming.fall.active = true;
                } else if (starting.startsWith("building-")) {
                    const construction = new Map([
                        ["building-up", ConstructionSlope.UPWARD],
                        ["building-level", ConstructionSlope.LEVEL],
                        ["building-down", ConstructionSlope.DOWNWARD],
                        ["building-vertical", ConstructionSlope.VERTICAL],
                    ]);
                    const vertical = starting === "building-vertical";
                    lemming.state = LemmingState.CONSTRUCTING;
                    lemming.constructionSlope = construction.get(starting);
                    lemming.motion.pose = vertical
                        ? LemmingPose.BUILD_VERTICAL
                        : LemmingPose.PLACE_BRICK;
                    lemming.motion.category = vertical
                        ? MotionCategory.RESTING
                        : MotionCategory.PLACING_BRICK;
                }
                if (starting.startsWith("digging-")) {
                    const digging = new Map([
                        ["digging-vertical", [DiggingSlope.VERTICAL, LemmingPose.DIG_VERTICAL]],
                        ["digging-down", [DiggingSlope.DOWNWARD, LemmingPose.DIG_DOWN]],
                        ["digging-up", [DiggingSlope.UPWARD, LemmingPose.DIG_UP]],
                        ["digging-level", [DiggingSlope.LEVEL, LemmingPose.DIG_LEVEL]],
                    ]);
                    lemming.state = LemmingState.DIGGING;
                    [lemming.diggingSlope, lemming.motion.pose] = digging.get(starting);
                    lemming.motion.category = MotionCategory.RESTING;
                }
                if (starting !== "empty" && (!scenario.drop || initial.kind))
                    lemming.carriedTool = new ChroniclesToolStack(
                        initial.kind ?? ToolKind.BRICK,
                        3,
                    );
                if (scenario.drop) {
                    lemming.command = LemmingCommand.DROP_TOOL;
                    droppedTool = lemming.carriedTool;
                    lemming.abilities.umbrella = initial.kind === ToolKind.UMBRELLA;
                    world.rewindClockMinute = () => {};
                    const inventory = new ChroniclesInventory({
                        onChange: ({ x, y }) => inventory.refreshCollisionColumn(collisions, x, y),
                    });
                    world.inventory = inventory;
                } else {
                    lemming.command = LemmingCommand.USE_TOOL;
                    toolSelection = world.toolSelection = new ChroniclesToolSelection();
                    toolSelection.begin(lemming);
                    toolSelection.point(preview);
                }
            }
            if (scenario.blocker) {
                const assignment = scenario.blocker.starting === "command";
                lemming.state = assignment ? LemmingState.WALKING : LemmingState.BLOCKING;
                lemming.motion.pose = scenario.blocker.starting
                    ? LemmingPose.WALK
                    : LemmingPose.BLOCK;
                lemming.motion.phase = scenario.blocker.phase;
                lemming.nextPose =
                    scenario.blocker.starting === true ? LemmingPose.BEGIN_BLOCK : LemmingPose.NONE;
                if (assignment) lemming.command = LemmingCommand.BLOCK;
            }
            if (scenario.resting) lemming.motion.category = MotionCategory.RESTING;
            if (scenario.construction) {
                const { state, quantity } = scenario.construction;
                lemming.state = LemmingState.CONSTRUCTING;
                lemming.constructionSlope = constructionSlopes.get(state);
                lemming.motion.pose =
                    state === 11
                        ? LemmingPose.BUILD_VERTICAL
                        : state === 6
                          ? LemmingPose.BUILD_STEP_UP
                          : state === 12
                            ? LemmingPose.BUILD_STEP_LEVEL
                            : LemmingPose.BUILD_STEP_DOWN;
                lemming.motion.category =
                    state === 11 ? MotionCategory.RESTING : MotionCategory.TOOL_ACTION;
                lemming.carriedTool = new ChroniclesToolStack(ToolKind.BRICK, quantity);
            }
            if (scenario.digging) {
                lemming.state = LemmingState.DIGGING;
                lemming.diggingSlope = diggingSlopes.get(scenario.digging.state);
                lemming.motion.pose = LemmingPose.RESUME_DIG;
                lemming.motion.category = MotionCategory.TOOL_ACTION;
                lemming.carriedTool = new ChroniclesToolStack(
                    ToolKind.SPADE,
                    scenario.digging.quantity,
                );
            }
            if (action) {
                const { starting, quantity } = action;
                lemming.carriedTool = actionTool
                    ? new ChroniclesToolStack(actionTool, quantity)
                    : null;
                lemming.command = actionCommand;
                lemming.abilities.umbrella = actionTool === ToolKind.UMBRELLA;
                if (starting === "turning") lemming.motion.pose = LemmingPose.TURN;
                else if (starting === "blocking") {
                    lemming.state = LemmingState.BLOCKING;
                    lemming.motion.pose = LemmingPose.BLOCK;
                } else if (starting === "resting") {
                    lemming.motion.pose = LemmingPose.REST;
                    lemming.motion.category = MotionCategory.RESTING;
                } else if (starting === "climbing") {
                    lemming.state = LemmingState.CLIMBING;
                    lemming.motion.pose = LemmingPose.CLIMB_STEP;
                    lemming.motion.category = MotionCategory.TOOL_ACTION;
                    lemming.abilities.clinging = true;
                    if (actionName !== "turn") lemming.command = null;
                } else if (starting === "hanging") {
                    lemming.state = LemmingState.SHIMMYING;
                    lemming.motion.pose = LemmingPose.SHIMMY_STEP;
                    lemming.motion.category = MotionCategory.TOOL_ACTION;
                    if (actionName !== "turn") lemming.command = null;
                } else if (starting === "falling") {
                    lemming.state = LemmingState.FALLING;
                    lemming.motion.pose = LemmingPose.FALL;
                    lemming.motion.category = MotionCategory.FALLING;
                    lemming.fall.active = true;
                }
                if (actionName === "turn") {
                    if (starting === "climbing")
                        lemming.carriedTool = new ChroniclesToolStack(ToolKind.SUCKER, quantity);
                    if (starting === "hanging")
                        lemming.carriedTool = new ChroniclesToolStack(ToolKind.SHIMMY, quantity);
                    if (starting === "jumping") {
                        lemming.state = LemmingState.JUMPING;
                        lemming.motion.pose = LemmingPose.JUMP_RISE;
                        lemming.motion.category = MotionCategory.JUMP_ARC;
                    }
                    if (starting === "swimming") {
                        lemming.state = LemmingState.IN_WATER;
                        lemming.motion.pose = LemmingPose.SWIM;
                        lemming.motion.category = MotionCategory.SWIMMING;
                        lemming.carriedTool = new ChroniclesToolStack(ToolKind.SWIM, quantity);
                    }
                    if (starting.startsWith("building-")) {
                        lemming.state = LemmingState.CONSTRUCTING;
                        lemming.constructionSlope = new Map([
                            ["building-up", ConstructionSlope.UPWARD],
                            ["building-level", ConstructionSlope.LEVEL],
                            ["building-down", ConstructionSlope.DOWNWARD],
                            ["building-vertical", ConstructionSlope.VERTICAL],
                        ]).get(starting);
                        const vertical = lemming.constructionSlope === ConstructionSlope.VERTICAL;
                        lemming.motion.pose = vertical
                            ? LemmingPose.BUILD_VERTICAL
                            : LemmingPose.PLACE_BRICK;
                        lemming.motion.category = vertical
                            ? MotionCategory.RESTING
                            : MotionCategory.PLACING_BRICK;
                        lemming.carriedTool = new ChroniclesToolStack(ToolKind.BRICK, quantity);
                    }
                    if (starting.startsWith("digging-")) {
                        lemming.state = LemmingState.DIGGING;
                        [lemming.diggingSlope, lemming.motion.pose] = new Map([
                            ["digging-vertical", [DiggingSlope.VERTICAL, LemmingPose.DIG_VERTICAL]],
                            ["digging-down", [DiggingSlope.DOWNWARD, LemmingPose.DIG_DOWN]],
                            ["digging-up", [DiggingSlope.UPWARD, LemmingPose.DIG_UP]],
                            ["digging-level", [DiggingSlope.LEVEL, LemmingPose.DIG_LEVEL]],
                        ]).get(starting);
                        lemming.motion.category = MotionCategory.RESTING;
                        lemming.carriedTool = new ChroniclesToolStack(ToolKind.SPADE, quantity);
                    }
                }
            }
            if (scenario.reaction) {
                const { starting, lemmingStyle } = scenario.reaction;
                world.lemmingStyle = lemmingStyle;
                lemming.hypnosisTimer = 36;
                if (starting === "hypnotized") {
                    lemming.state = LemmingState.HYPNOTIZED;
                    lemming.nextPose = LemmingPose.HYPNOTIZED;
                } else if (starting === "hypnosis-death") {
                    lemming.state = LemmingState.HYPNOSIS_DEATH;
                    lemming.nextPose = LemmingPose.HYPNOSIS_DEATH_BEGIN;
                    lemming.hypnosisTimer = 0;
                } else if (starting === "grabbed") {
                    lemming.state = LemmingState.GRABBED;
                    lemming.nextPose = LemmingPose.GRABBED_BEGIN;
                    lemming.hypnosisTimer = 0;
                } else if (starting === "forced-turn") lemming.nextPose = LemmingPose.TURN;
                else if (starting.startsWith("captured")) {
                    lemming.nextPose = LemmingPose.CAPTURED;
                    lemming.hypnosisTimer = 0;
                    lemming.motion.phase = starting !== "captured-other-phase";
                } else if (starting.endsWith("-falling")) {
                    lemming.motion.pose = LemmingPose.FALL;
                    lemming.motion.category = MotionCategory.FALLING;
                    lemming.fall.active = true;
                    lemming.hypnosisTimer = 0;
                    lemming.state =
                        starting === "grabbed-falling"
                            ? LemmingState.GRABBED
                            : LemmingState.HYPNOSIS_DEATH;
                    lemming.nextPose =
                        starting === "grabbed-falling"
                            ? LemmingPose.GRABBED_BEGIN
                            : LemmingPose.HYPNOSIS_DEATH_BEGIN;
                }
            }
            const tool = scenario.tool ?? (scenario.umbrella ? ToolKind.UMBRELLA : null);
            if (!scenario.drop && !action) lemming.abilities.umbrella = tool === ToolKind.UMBRELLA;
            if (tool) lemming.carriedTool = new ChroniclesToolStack(tool, scenario.quantity);
            const digest = createHash("sha256");
            const terrainDigest = createHash("sha256");
            const cells = Buffer.alloc(collisions.cells.length * 4);
            for (let tick = 0; tick < scenario.ticks; tick++) {
                currentTick = tick;
                if (scenario.toolSelection?.confirmAt === tick)
                    toolSelection.confirm({
                        preserveFacing: scenario.toolSelection.preserveFacing,
                    });
                if (scenario.blocker?.starting === "command" && tick === 90)
                    lemming.command = LemmingCommand.BLOCK;
                if (scenario.blocker?.removeSupport && tick === 60)
                    for (let row = 33; row < 65; row++)
                        for (let column = 39; column < 42; column++)
                            collisions.cells[row * collisions.width + column] &= ~0x00200000;
                regionUpdates?.step();
                lemming.update(world, motions);
                if (scenario.drop)
                    world.inventory.stepGround(collisions, {
                        supportChanged: scenario.supportChanges.includes(tick),
                        playEffect: world.playEffect,
                    });
                const values = snapshot(lemming, { pickup, clock, regionUpdates, toolSelection });
                if (scenario.drop) {
                    const entry = world.inventory.entries.get(droppedTool);
                    const state = droppedTool?.removed
                        ? 3
                        : entry?.moving
                          ? 1
                          : entry?.group
                            ? 2
                            : 0;
                    values.push(
                        Number(Boolean(lemming.previousPickup)),
                        state,
                        state ? (entry?.x ?? 0) : 0,
                        state ? (entry?.y ?? 0) : 0,
                    );
                }
                assert.ok(values.every(Number.isInteger), `Invalid actor snapshot at tick ${tick}`);
                const bytes = Buffer.alloc(values.length * 2);
                values.forEach((value, index) => bytes.writeUInt16LE(value & 65535, index * 2));
                digest.update(bytes);
                if (scenario.construction || scenario.digging || scenario.drop) {
                    collisions.cells.forEach((value, i) => cells.writeUInt32LE(value, i * 4));
                    terrainDigest.update(cells);
                }
                const sample = scenario.samples.find((sample) => sample.tick === tick);
                if (sample)
                    assert.deepEqual(
                        values,
                        sample.values,
                        `${JSON.stringify(scenario)} tick ${tick}`,
                    );
                frames++;
            }
            if (scenario.terminalTick !== null && scenario.terminalTick !== undefined) {
                currentTick = scenario.terminalTick;
                lemming.update(world, motions);
                assert.equal(lemming.removed, true, "original immediate removal tick");
            }
            assert.equal(digest.digest("hex"), scenario.framesSha256, JSON.stringify(scenario));
            if (scenario.effects) assert.deepEqual(effects, scenario.effects);
            if (scenario.fires) assert.deepEqual(fires, scenario.fires);
            if (
                scenario.construction ||
                scenario.digging ||
                scenario.toolSelection ||
                scenario.drop ||
                scenario.reaction
            ) {
                if (scenario.construction || scenario.digging || scenario.drop)
                    assert.equal(terrainDigest.digest("hex"), scenario.terrainSha256);
                assert.deepEqual(
                    secondary,
                    scenario.secondary.map(([tick, x, y, , offset]) => [tick, x, y, offset]),
                );
            }
        }
        assert.equal(frames, expectedFrames);
    });
}
