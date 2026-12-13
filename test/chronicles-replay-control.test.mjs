import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesReplayController } from "../src/engines/chronicles/replay/controller.mjs";
import {
    decodeReplayCommand,
    encodeReplayCommand,
} from "../src/engines/chronicles/replay/commands.mjs";
import { ChroniclesGameplayInput } from "../src/engines/chronicles/input/gameplay.mjs";
import * as Toolbar from "../src/engines/chronicles/graphics/toolbar-animation.mjs";
import { ChroniclesLemming } from "../src/engines/chronicles/lemming.mjs";
import { ChroniclesToolSelection } from "../src/engines/chronicles/tool-selection.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-replay-control.json", import.meta.url)),
);
const events = reference.records.map(([tick, argument, command]) => ({
    tick,
    ...decodeReplayCommand(argument, command),
}));

test("replay ownership follows original takeover, terminal R, EOF and attract rules", () => {
    for (const { adults, attract, index, tick, command, result } of reference.cases) {
        const animation = new Toolbar.ChroniclesToolbarAnimation();
        animation.select(4);
        const world = {
            paused: false,
            learner: false,
            toolSelection: new ChroniclesToolSelection(),
            lemmings: [new ChroniclesLemming(1, 100, 100)],
            playEffect() {},
        };
        const input = new ChroniclesGameplayInput(
            world,
            { width: 320, height: 160 },
            { animation, select: (action) => animation.select(action) },
        );
        const replay = new ChroniclesReplayController(input, {
            events,
            adults,
            attract,
            population: 20,
        });
        replay.tape.index = index;
        replay.tape.tick = tick;
        if (command) {
            const [tag, argument, detail] = command;
            replay.live(decodeReplayCommand(argument, tag * 4096 + detail));
        }
        replay.playback();
        replay.tape.advance(world);
        const requests = input.requests.map(({ type }) => type);
        const exiting = requests.includes("end-demonstration")
            ? 1
            : requests.some((type) => ["exit", "restart"].includes(type))
              ? 7
              : 0;
        assert.equal(exiting, result.exit);
        assert.equal(requests.includes("restart") || replay.playing, result.playing);
        assert.equal(replay.tape.tick, result.tick);
        const written = replay
            .recording()
            .events.map(({ tick, ...event }) => [tick, ...encodeReplayCommand(event)]);
        assert.deepEqual(written, result.records, JSON.stringify({ adults, attract, command }));
        if (result.exit !== 7) {
            assert.equal(world.learner, result.learner);
            assert.equal(world.paused, result.paused);
            assert.equal(input.fastForward, result.fast);
            assert.equal(animation.selected, result.selected);
        }
        // Exit/restart flags make the original immediately reload its screens and input state.
        // The browser lifecycle tests check that handoff after this command-level boundary.
    }
});

test("mouse-down retains its actor when the pointer moves before the next update", () => {
    for (const { pressedActor, laterActor, argument, command } of reference.mouseSnapshot) {
        const animation = new Toolbar.ChroniclesToolbarAnimation(),
            actors = [new ChroniclesLemming(1, 100, 80), new ChroniclesLemming(2, 140, 80)],
            world = {
                lemmings: actors,
                toolSelection: new ChroniclesToolSelection(),
                collisions: { at: () => 0 },
                playEffect() {},
            };
        const input = new ChroniclesGameplayInput(
            world,
            { width: 320, height: 160, x: 0, y: 0 },
            { animation, select: (action) => animation.select(action), step() {} },
        );
        const replay = new ChroniclesReplayController(input, { population: 20 });
        const move = (id) => input.move({ x: actors[id - 1].motion.x + 8, y: 88 });
        move(pressedActor);
        input.press(0);
        input.release(0);
        move(laterActor);
        replay.step();
        assert.deepEqual(encodeReplayCommand(replay.tape.events.at(-1)), [argument, command]);
        assert.equal(actors[pressedActor - 1].nextPose, 69);
        assert.equal(actors[laterActor - 1].nextPose, 0);
    }
});
