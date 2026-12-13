import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesMotions } from "../src/engines/chronicles/assets/motions.mjs";
import { ChroniclesLemming } from "../src/engines/chronicles/lemming.mjs";
import { ChroniclesCollisionMap } from "../src/engines/chronicles/collision.mjs";
import {
    LemmingPose as Pose,
    LemmingState as State,
} from "../src/engines/chronicles/lemming-states.mjs";
import { readStyleObjects } from "../src/engines/chronicles/assets/styles.mjs";
import { ChroniclesObject } from "../src/engines/chronicles/objects.mjs";
import { ChroniclesObjectContacts } from "../src/engines/chronicles/object-contacts.mjs";
import { ChroniclesRegionUpdates } from "../src/engines/chronicles/region-updates.mjs";
import { ChroniclesInventory } from "../src/engines/chronicles/inventory.mjs";
import { LemmingCommand as Command } from "../src/engines/chronicles/lemming-states.mjs";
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
const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-contact-controller.json", import.meta.url)),
);
const motionBytes = await readFile(
    new URL("../assets/the-lemmings-chronicles/graphics/lemdata3.dat", import.meta.url),
);
const motions = new ChroniclesMotions(motionBytes);
const snapshot = (actor) => {
    const m = actor.motion;
    return [
        m.x,
        m.y,
        m.pendingX,
        m.pendingY,
        m.originX,
        m.originY,
        0,
        m.height,
        Number(actor.direction > 0) | (Number(m.phase) << 1),
        actor.lastStepDepth,
        actor.fall.probeDepth,
        actor.fall.counter,
        m.pose,
        m.category,
        actor.state === State.DYING
            ? 4
            : actor.state === State.TRIGGERED
              ? 10
              : actor.state === State.BLOCKING
                ? 3
                : actor.state === State.WALKING
                  ? 2
                  : 1,
        actor.nextPose,
        actor.command === Command.SETTLE_FOR_PICKUP ? 28 : actor.command === Command.BLOCK ? 6 : 0,
        m.remaining,
        actor.frame.sprite,
        actor.contactKind,
    ];
};
test("coupled actor/object updates preserve contacts and exit-door completion", () => {
    assert.equal(createHash("sha256").update(motionBytes).digest("hex"), reference.motionSha256);
    let total = 0;
    for (const scenario of reference.cases) {
        const actor = new ChroniclesLemming(1, scenario.x, 64, {
            direction: scenario.right ? 1 : -1,
            state: State.WALKING,
            pose:
                scenario.starting === "resting"
                    ? Pose.REST
                    : scenario.starting === "transition"
                      ? Pose.WALK_TRANSITION
                      : Pose.WALK,
        });
        actor.motion.category = scenario.starting === "resting" ? 8 : 0;
        if (scenario.starting === "block-command") actor.command = Command.BLOCK;
        const bank = styles[scenario.style - 1];
        const object = new ChroniclesObject(
            1,
            { x: scenario.objectX, y: scenario.objectY },
            bank.definitions.get(scenario.id),
            true,
        );
        object.active = scenario.setup === "busy";
        const sounds = [];
        let tick = 0;
        const collisions = new ChroniclesCollisionMap(640, 320);
        for (let y = 33; y < collisions.height; y++)
            for (let x = 0; x < collisions.width; x++)
                collisions.cells[y * collisions.width + x] = 0x00200000;
        collisions.stamp(bank.collision(scenario.id), object.x, object.y, { reference: 0x100 });
        const world = {
            collisions,
            inventory: new ChroniclesInventory(),
            regionUpdates: new ChroniclesRegionUpdates(collisions, { unlimited: true }),
            playEffect: (id) => sounds.push([tick, id]),
            contactSupport: () => assert.fail("Unexpected support damage"),
        };
        world.objectContacts = new ChroniclesObjectContacts(
            collisions,
            new Map([[1, object]]),
            world.playEffect,
        );
        const hash = createHash("sha256");
        for (tick = 0; tick < scenario.ticks; tick++) {
            actor.update(world, motions);
            object.advance();
            const values = [
                ...snapshot(actor),
                object.frame,
                object.delay,
                object.remainingLoops,
                Number(object.active),
            ];
            const sample = scenario.samples.find((sample) => sample.tick === tick);
            if (sample)
                assert.deepEqual(values, sample.values, `${JSON.stringify(scenario)} ${tick}`);
            const bytes = Buffer.alloc(values.length * 2);
            values.forEach((value, i) => bytes.writeUInt16LE(value & 65535, i * 2));
            hash.update(bytes);
            total++;
        }
        assert.equal(hash.digest("hex"), scenario.framesSha256, JSON.stringify(scenario));
        assert.deepEqual(sounds, scenario.effects);
    }
    assert.equal(
        total,
        reference.cases.reduce((sum, item) => sum + item.ticks, 0),
    );
});
