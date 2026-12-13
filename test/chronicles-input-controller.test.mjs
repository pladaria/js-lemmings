import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesMotions } from "../src/engines/chronicles/assets/motions.mjs";
import { ChroniclesCollisionMap, CollisionField } from "../src/engines/chronicles/collision.mjs";
import { ChroniclesLemming } from "../src/engines/chronicles/lemming.mjs";
import { ChroniclesInventory } from "../src/engines/chronicles/inventory.mjs";
import { ChroniclesRegionUpdates } from "../src/engines/chronicles/region-updates.mjs";
import {
    ChroniclesToolSelection,
    ToolDirection,
} from "../src/engines/chronicles/tool-selection.mjs";
import { ChroniclesToolStack } from "../src/engines/chronicles/tools.mjs";
import { queueToolbarAction } from "../src/engines/chronicles/input/actions.mjs";
import {
    LemmingCommand as Command,
    LemmingPose as Pose,
    LemmingState as State,
    MotionCategory,
} from "../src/engines/chronicles/lemming-states.mjs";
import { ConstructionSlope } from "../src/engines/chronicles/physics/building.mjs";
import { DiggingSlope } from "../src/engines/chronicles/physics/digging.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-input-controller.json", import.meta.url)),
);
const motions = new ChroniclesMotions(
    await readFile(
        new URL("../assets/the-lemmings-chronicles/graphics/lemdata3.dat", import.meta.url),
    ),
);
const states = new Map([
    [State.FALLING, 1],
    [State.WALKING, 2],
    [State.BLOCKING, 3],
    [State.DYING, 4],
    [State.JUMPING, 5],
    [State.PLANTING_BOMB, 7],
    [State.CLIMBING, 9],
    [State.DIG_FALLING, 18],
    [State.DIG_RECOVERY, 19],
    [State.FLOATING, 20],
    [State.SHIMMYING, 21],
    [State.IN_WATER, 24],
]);
const commands = new Map([
    [null, 0],
    [Command.TURN, 69],
    [Command.BLOCK, 6],
    [Command.JUMP, 49],
    [Command.USE_TOOL, 75],
    [Command.DROP_TOOL, 70],
    [Command.PLANT_BOMB, 5],
    [Command.THROW_GRENADE, 145],
    [Command.HADOKEN, 101],
    [Command.SHIMMY, 116],
    [Command.CHOOSE_CONSTRUCTION, 7],
    [Command.CHOOSE_DIGGING, 99],
    [Command.BUILD_UPWARD, 38],
    [Command.BUILD_LEVEL, 81],
    [Command.BUILD_DOWNWARD, 82],
    [Command.BUILD_VERTICAL, 79],
    [Command.DIG_VERTICAL, 85],
    [Command.DIG_UPWARD, 91],
    [Command.DIG_LEVEL, 88],
    [Command.DIG_DOWNWARD, 94],
    [Command.SETTLE_FOR_PICKUP, 28],
    [Command.TAKE_HERE, 47],
    [Command.TAKE_AHEAD, 46],
]);
const construction = new Map([
    [ConstructionSlope.UPWARD, 6],
    [ConstructionSlope.VERTICAL, 11],
    [ConstructionSlope.LEVEL, 12],
    [ConstructionSlope.DOWNWARD, 13],
]);
const digging = new Map([
    [DiggingSlope.VERTICAL, 14],
    [DiggingSlope.DOWNWARD, 15],
    [DiggingSlope.UPWARD, 16],
    [DiggingSlope.LEVEL, 17],
]);

function snapshot(actor, selection) {
    const motion = actor.motion;
    const state =
        actor.state === State.CONSTRUCTING
            ? construction.get(actor.constructionSlope)
            : actor.state === State.DIGGING
              ? digging.get(actor.diggingSlope)
              : states.get(actor.state);
    return [
        motion.x,
        motion.y,
        motion.pendingX,
        motion.pendingY,
        motion.originX,
        motion.originY,
        motion.pose,
        state | (actor.outside ? 128 : 0),
        actor.nextPose,
        commands.get(actor.command),
        motion.remaining,
        actor.frame?.sprite,
        Number(Boolean(actor.carriedTool)),
        actor.carriedTool?.quantity ?? 0,
        Number(Boolean(selection.pendingActor)),
        selection.pendingActor === actor ? 0x100 : 0,
        Number(selection.open),
    ];
}

test("toolbar requests preserve actor boundaries and pending tool-selection ownership", () => {
    for (const scenario of reference.cases) {
        const collisions = new ChroniclesCollisionMap(reference.width, reference.height);
        for (let row = 33; row < collisions.height; row++)
            for (let column = 0; column < collisions.width; column++)
                collisions.cells[row * collisions.width + column] = CollisionField.SOLID;
        const selection = new ChroniclesToolSelection();
        const regionUpdates = new ChroniclesRegionUpdates(collisions, { unlimited: true });
        const inventory = new ChroniclesInventory({
            onChange: ({ x, y }) => inventory.refreshCollisionColumn(collisions, x, y),
        });
        const world = {
            collisions,
            regionUpdates,
            inventory,
            toolSelection: selection,
            brickBlocks: [7, 8],
            playEffect() {},
            addMotionEffect() {},
            plantBomb() {},
            throwGrenade() {},
            fireHadoken() {},
            rewindClockMinute() {},
            contactSupport: (x, y) => regionUpdates.contactSupport(x, y),
        };
        const actor = new ChroniclesLemming(1, 320, 64, {
            direction: scenario.right ? 1 : -1,
            state: scenario.starting === "blocking" ? State.BLOCKING : State.WALKING,
            pose:
                scenario.starting === "blocking"
                    ? Pose.BLOCK
                    : scenario.starting === "resting"
                      ? Pose.REST
                      : Pose.WALK,
        });
        if (scenario.starting === "resting") actor.motion.category = MotionCategory.RESTING;
        if (scenario.kind) actor.carriedTool = new ChroniclesToolStack(scenario.kind, 3);
        const digest = createHash("sha256");
        const label = JSON.stringify({ ...scenario, samples: undefined });
        for (let tick = 0; tick < scenario.ticks; tick++) {
            if (tick === scenario.requestAt)
                assert.equal(
                    Number(queueToolbarAction(actor, scenario.action, selection)),
                    scenario.accepted,
                    label,
                );
            if (tick === scenario.confirmed) {
                selection.point(ToolDirection.RIGHT);
                selection.confirm();
            }
            regionUpdates.step();
            actor.update(world, motions);
            inventory.stepGround(collisions, { playEffect: world.playEffect });
            const values = snapshot(actor, selection);
            assert.ok(values.every(Number.isInteger), `${label}, tick ${tick}: invalid snapshot`);
            const sample = scenario.samples.find((sample) => sample.tick === tick);
            if (sample) assert.deepEqual(values, sample.values, `${label}, tick ${tick}`);
            const bytes = Buffer.alloc(values.length * 2);
            values.forEach((value, index) => bytes.writeUInt16LE(value & 65535, index * 2));
            digest.update(bytes);
        }
        assert.equal(digest.digest("hex"), scenario.framesSha256, label);
    }
});
