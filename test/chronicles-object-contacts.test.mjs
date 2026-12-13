import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { readStyleObjects } from "../src/engines/chronicles/assets/styles.mjs";
import { ChroniclesCollisionMap } from "../src/engines/chronicles/collision.mjs";
import { ChroniclesObjectContacts } from "../src/engines/chronicles/object-contacts.mjs";
import { ChroniclesObject } from "../src/engines/chronicles/objects.mjs";
import { ChroniclesLemming } from "../src/engines/chronicles/lemming.mjs";
import { LemmingCommand, LemmingState } from "../src/engines/chronicles/lemming-states.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-object-contacts.json", import.meta.url)),
);
const styles = await Promise.all(
    [1, 2, 3].map(async (id) =>
        readStyleObjects(
            ...(await Promise.all(
                ["obj", "frl", "blk"].map((ext) =>
                    readFile(
                        new URL(
                            `../assets/the-lemmings-chronicles/styles/perm00${id}.${ext}`,
                            import.meta.url,
                        ),
                    ),
                ),
            )),
        ),
    ),
);

test("4,608 object contacts match original foot alignment, activation and busy rules", () => {
    for (const scenario of reference.cases) {
        const { style, id, category, right, setup, placement, blocking } = scenario;
        const definition = styles[style - 1].definitions.get(id);
        const objects = [1, 2].map((id) => {
            const object = new ChroniclesObject(id, { x: 0, y: 0 }, definition, true);
            object.active = setup === "busy";
            object.remainingLoops = Number(setup !== "spent");
            return object;
        });
        const map = new ChroniclesCollisionMap(640, 320);
        const direction = right ? 1 : -1;
        const front = direction * 8;
        const columns =
            placement === "center"
                ? [[320, 1]]
                : placement === "ahead"
                  ? [[320 + front, 1]]
                  : placement === "split"
                    ? [
                          [320, 1],
                          [320 - front, 2],
                      ]
                    : [[320 - front, 1]];
        if (!(definition.widthCells & 1) && placement === "center") columns.push([320 - front, 1]);
        for (const [x, reference] of columns) map.set(x / 8, 32, 0x40000000 | (reference << 8));
        const actor = new ChroniclesLemming(1, 320, 64, { direction });
        actor.motion.category = category;
        if (blocking) actor.command = LemmingCommand.BLOCK;
        let activations = 0;
        for (const object of objects) {
            const activate = object.activate.bind(object);
            object.activate = () => {
                const changed = activate();
                activations += Number(changed);
                return changed;
            };
        }
        const sounds = [];
        const contacts = new ChroniclesObjectContacts(
            map,
            new Map(objects.map((object) => [object.id, object])),
            (id) => sounds.push(id),
        );
        contacts.process(actor);
        const state =
            actor.state === LemmingState.TRIGGERED
                ? 10
                : actor.state === LemmingState.BLOCKING
                  ? 3
                  : 2;
        const command =
            actor.command === LemmingCommand.SETTLE_FOR_PICKUP
                ? 28
                : actor.command === LemmingCommand.BLOCK
                  ? 6
                  : 0;
        assert.deepEqual(
            [
                state,
                command,
                actor.contactKind ?? 0,
                ...objects.map((object) => Number(object.active)),
                activations,
                ...sounds,
            ],
            scenario.result,
            JSON.stringify(scenario),
        );
    }
});
