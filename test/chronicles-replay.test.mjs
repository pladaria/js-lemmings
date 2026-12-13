import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ReplayCommand, decodeReplayCommand } from "../src/engines/chronicles/replay/commands.mjs";
import {
    ChroniclesReplay,
    readChroniclesReplay,
    writeChroniclesReplay,
} from "../src/engines/chronicles/replay/recording.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-replay.json", import.meta.url)),
);
const wireBytes = (records) => {
    const bytes = Buffer.alloc(records.length * 8);
    records.forEach(([tick, argument, command], index) => {
        bytes.writeUInt32LE(tick, index * 8);
        bytes.writeUInt16LE(argument, index * 8 + 4);
        bytes.writeUInt16LE(command, index * 8 + 6);
    });
    return bytes;
};

test("REP playback matches original reads, simultaneous input and unsigned timestamps", () => {
    let checked = 0;
    for (const { records, requests } of reference.playback) {
        const bytes = wireBytes(records),
            events = readChroniclesReplay(bytes),
            replay = new ChroniclesReplay(events);
        assert.deepEqual(Buffer.from(writeChroniclesReplay(events)), bytes);
        replay.rewind();
        let eventIndex = 0;
        for (const [tick, expected, ended] of requests) {
            replay.tick = tick;
            const event = replay.next();
            if (expected) {
                const [tag, argument, command] = expected;
                assert.equal(command >>> 12, tag);
                assert.deepEqual(event, {
                    tick: records[eventIndex++][0],
                    ...decodeReplayCommand(argument, command),
                });
            } else assert.equal(event, null);
            assert.equal(replay.playing, !ended);
            checked++;
        }
        assert.equal(eventIndex, records.length);
    }
    assert.equal(checked, 2443);
});

test("replay time follows all original pause, suspension and single-step gates", () => {
    for (const [start, paused, suspended, singleStep, expected] of reference.clock) {
        const replay = new ChroniclesReplay();
        replay.tick = start;
        replay.advance({ paused, suspended, singleStep });
        assert.equal(replay.tick, expected);
    }
});

test("native recording retains original record bytes and the terminal restart command", () => {
    for (const row of reference.recording) {
        const [tick, argument, command] = row,
            replay = new ChroniclesReplay();
        replay.tick = tick;
        replay.record(decodeReplayCommand(argument, command));
        assert.deepEqual(Buffer.from(replay.export({ restart: false })), wireBytes([row]));
        assert.deepEqual(readChroniclesReplay(replay.export()).at(-1), {
            tick,
            type: ReplayCommand.KEY,
            scanCode: 0x13,
        });
    }
});

test("taking over a replay retains dispatched input and replaces future actions", () => {
    const events = [0, 4, 9].map((tick) => ({ tick, type: ReplayCommand.KEY, scanCode: 87 })),
        replay = new ChroniclesReplay(events);
    events[0].scanCode = 1;
    replay.rewind();
    assert.equal(replay.record({ type: ReplayCommand.KEY, scanCode: 1 }), false);
    assert.equal(replay.next().scanCode, 87);
    replay.takeOver();
    replay.tick = 2;
    replay.record({ type: ReplayCommand.KEY, scanCode: 59 });
    assert.deepEqual(
        replay.events.map(({ tick }) => tick),
        [0, 2],
    );
    assert.equal(replay.next(), null);
    replay.rewind();
    assert.equal(replay.next().scanCode, 87);
    replay.tick = 2;
    assert.equal(replay.next().scanCode, 59);
    assert.equal(replay.playing, true, "EOF is observed on the following read, like DOS");
    assert.equal(replay.next(), null);
    assert.equal(replay.playing, false);
});

test("all original demonstration files decode as actions and re-encode unchanged", async () => {
    for (let level = 995; level <= 999; level++) {
        const bytes = await readFile(
            new URL(
                `../assets/the-lemmings-chronicles/levels/replay/level${level}.rep`,
                import.meta.url,
            ),
        );
        const events = readChroniclesReplay(bytes);
        assert.equal(events[0].type, ReplayCommand.POPULATION);
        assert.equal(
            events.filter((event) => event.type === ReplayCommand.TUTORIAL_TEXT).length > 0,
            true,
        );
        assert.deepEqual(Buffer.from(writeChroniclesReplay(events)), bytes);
    }
});

test("invalid replay data fails before it can enter simulation", () => {
    assert.throws(() => readChroniclesReplay(new Uint8Array(7)), /Truncated/);
    assert.throws(() => decodeReplayCommand(1, 0x2004), /actor/);
    assert.throws(() => decodeReplayCommand(208, 0x2006), /actor/);
    assert.throws(() => decodeReplayCommand(3, 0x8000), /direction/);
    assert.throws(() => decodeReplayCommand(0, 0x4000), /Unsupported/);
    assert.throws(
        () =>
            readChroniclesReplay(
                wireBytes([
                    [2, 1, 0xc000],
                    [1, 1, 0xc000],
                ]),
            ),
        /out of order/,
    );
    assert.throws(
        () => writeChroniclesReplay([{ tick: -1, type: ReplayCommand.KEY, scanCode: 1 }]),
        /timestamp/,
    );
    assert.throws(
        () => writeChroniclesReplay([{ tick: 0, type: ReplayCommand.KEY, scanCode: -1 }]),
        /command/,
    );
    assert.throws(() => writeChroniclesReplay([{ tick: 0, type: "unknown" }]), /command/);
});
