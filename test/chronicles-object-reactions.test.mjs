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
const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-object-reactions.json", import.meta.url)),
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
        actor.state === State.DYING ? 4 : 10,
        actor.nextPose,
        0,
        m.remaining,
        actor.frame.sprite,
        actor.contactKind,
    ];
};
test("3,048 original object-reaction updates preserve exit waits and all trap sequences", () => {
    assert.equal(createHash("sha256").update(motionBytes).digest("hex"), reference.motionSha256);
    let total = 0;
    for (const scenario of reference.cases) {
        const actor = new ChroniclesLemming(1, 320, 64, {
            direction: scenario.right ? 1 : -1,
            state: State.TRIGGERED,
            pose:
                scenario.starting === "resting"
                    ? Pose.REST
                    : scenario.starting === "transition"
                      ? Pose.WALK_TRANSITION
                      : Pose.WALK,
        });
        actor.motion.category = scenario.starting === "resting" ? 8 : 0;
        actor.contactKind = scenario.kind;
        actor.rescued = scenario.kind === 1;
        const sounds = [];
        let tick = 0;
        const world = {
            collisions: new ChroniclesCollisionMap(640, 320),
            objectContacts: { canEnterExit: () => tick >= scenario.readyAfter },
            playEffect: (id) => sounds.push([tick, id]),
        };
        const hash = createHash("sha256");
        for (tick = 0; tick < scenario.ticks; tick++) {
            actor.update(world, motions);
            const values = snapshot(actor);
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
        assert.equal(actor.removed, false);
        actor.update(world, motions);
        assert.equal(actor.removed, true);
        assert.equal(actor.rescued, scenario.kind === 1);
    }
    assert.equal(total, 3048);
});
