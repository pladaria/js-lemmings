import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { decodeReplayCommand } from "../src/engines/chronicles/replay/commands.mjs";
import { ChroniclesGameplayInput } from "../src/engines/chronicles/input/gameplay.mjs";
import { ChroniclesLemming } from "../src/engines/chronicles/lemming.mjs";
import { ChroniclesPopulation } from "../src/engines/chronicles/population.mjs";
import { ChroniclesSimulation } from "../src/engines/chronicles/simulation.mjs";
import * as Toolbar from "../src/engines/chronicles/graphics/toolbar-animation.mjs";
import {
    ChroniclesToolSelection,
    TOOL_DIRECTIONS,
} from "../src/engines/chronicles/tool-selection.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-replay-dispatch.json", import.meta.url)),
);

test("semantic replay commands match original DOS command execution and retention", () => {
    for (const { command, paused, fast, selected, armed, empty, result } of reference.cases) {
        const sounds = [],
            actor = new ChroniclesLemming(1, 100, 100),
            population = new ChroniclesPopulation(20, 10),
            animation = new Toolbar.ChroniclesToolbarAnimation();
        population.empty = empty;
        population.active = empty ? 0 : 1;
        animation.select(selected);
        const world = {
            paused,
            population,
            lemmings: [actor],
            nukeCountdown: 0,
            toolSelection: new ChroniclesToolSelection(),
            playEffect: (id) => sounds.push(id),
            startNuke: ChroniclesSimulation.prototype.startNuke,
        };
        const input = new ChroniclesGameplayInput(
            world,
            { width: 320, height: 160 },
            {
                animation,
                select: (action) => animation.select(action),
            },
        );
        input.fastForward = fast;
        input.nukeArmRemaining = armed ? 6 : 0;
        input.entryPopulation = 20;
        const [tag, argument, detail] = command;
        const retained = input.applyCommand(decodeReplayCommand(argument, tag * 4096 + detail));
        const actual = {
            paused: world.paused,
            fast: input.fastForward,
            selected: animation.selected,
            armed: Boolean(input.nukeArmRemaining),
            armTime: input.nukeArmRemaining,
            nuked: Boolean(world.nukeCountdown),
            nukeTime: world.nukeCountdown,
            population: population.unreleased,
            entryPopulation: input.entryPopulation,
            action: actor.nextPose,
            pending: Boolean(world.toolSelection.pendingActor),
            sounds,
            retained,
            direction: world.toolSelection.preview
                ? 2 ** TOOL_DIRECTIONS.indexOf(world.toolSelection.preview)
                : 0,
            preserveFacing: command[0] === 8 ? world.toolSelection.preserveFacing : false,
        };
        assert.deepEqual(
            actual,
            { ...result, armTime: result.armed ? result.armTime : 0 },
            JSON.stringify({ command, paused, fast, selected, armed, empty }),
        );
    }
});

test("cancelling direction selection preserves the original last confirmation flag", () => {
    for (const { command, facing, open, direction, preserveFacing } of reference.cancellation) {
        const actor = new ChroniclesLemming(1, 100, 100),
            selection = new ChroniclesToolSelection(),
            animation = new Toolbar.ChroniclesToolbarAnimation();
        selection.begin(actor);
        animation.select(4);
        const world = { toolSelection: selection, lemmings: [actor], playEffect() {} },
            history = { preserveFacing: facing };
        const input = new ChroniclesGameplayInput(
            world,
            { width: 320, height: 160 },
            { animation, select: (action) => animation.select(action) },
            { history },
        );
        const [tag, argument, detail] = command;
        input.applyCommand(decodeReplayCommand(argument, tag * 4096 + detail));
        assert.equal(selection.open, open);
        assert.equal(direction, 0);
        assert.equal(selection.preview, null);
        assert.equal(selection.preserveFacing, preserveFacing);
        assert.equal(history.preserveFacing, facing);
    }
});
