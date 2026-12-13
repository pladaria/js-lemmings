import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { readHmiSong } from "../src/engines/chronicles/audio/hmi.mjs";
import { ChroniclesHmiSequencer } from "../src/engines/chronicles/audio/sequencer.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-hmi-sequencer.json", import.meta.url)),
);

test("all nine HMI songs match the original timer and loop dispatch", async () => {
    let total = 0;
    for (const entry of reference.cases) {
        const name = `tune${String(entry.song).padStart(3, "0")}.hmi`;
        const song = readHmiSong(
            await readFile(
                new URL(`../assets/the-lemmings-chronicles/audio/gravis/${name}`, import.meta.url),
            ),
        );
        let tick = 0;
        const events = [];
        const sequencer = new ChroniclesHmiSequencer(song, (status, data) =>
            events.push([tick, [status, ...data]]),
        );
        for (tick = 0; tick < entry.ticks; tick++) sequencer.tick();
        assert.equal(events.length, entry.events, name);
        assert.equal(
            createHash("sha256").update(JSON.stringify(events)).digest("hex"),
            entry.digest,
            name,
        );
        assert.deepEqual(events.slice(0, 6), entry.first);
        assert.deepEqual(events.slice(-6), entry.last);
        total += events.length;
    }
    assert.equal(total, 72690);
});
