import { ChroniclesRegionUpdates } from "../src/engines/chronicles/region-updates.mjs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesCreature } from "../src/engines/chronicles/creature.mjs";
import { CreatureKind } from "../src/engines/chronicles/creature-states.mjs";
import { ChroniclesCreatureMotions } from "../src/engines/chronicles/assets/creature-motions.mjs";
import { ChroniclesCollisionMap } from "../src/engines/chronicles/collision.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-creature-controller.json", import.meta.url)),
);
const motions = new ChroniclesCreatureMotions(
    await readFile(
        new URL("../assets/the-lemmings-chronicles/graphics/credata3.dat", import.meta.url),
    ),
);
const kinds = [
    null,
    CreatureKind.HYPNOTIST,
    CreatureKind.BURROWER,
    CreatureKind.WEASEL,
    CreatureKind.SHADOW,
];
const snapshot = (actor, initial = false) => {
    const m = actor.motion;
    return [
        m.x,
        m.y,
        m.pendingX,
        m.pendingY,
        m.originX,
        m.originY,
        m.width,
        m.height,
        actor.direction > 0 ? 1 : 0,
        actor.pose,
        actor.spawnY,
        actor.kind === CreatureKind.BURROWER ? actor.burrowRemaining : actor.targetY,
        actor.targetDirection,
        actor.removed ? 255 : 0,
        m.remaining,
        m.spriteBank,
        actor.removed ? 0 : 1,
        initial ? 0 : actor.frame.sprite,
    ];
};

test("all initialized creature kinds match their original allocation records", () => {
    for (const scenario of reference.initial) {
        const actor = new ChroniclesCreature(
            1,
            kinds[scenario.kind],
            scenario.x,
            scenario.y,
            scenario.facing ? 1 : -1,
            motions,
        );
        assert.deepEqual(snapshot(actor, true), scenario.result, JSON.stringify(scenario));
    }
});

test("creature motion, AI, water, hits and removal match complete original trajectories", () => {
    for (const [index, scenario] of reference.cases.entries()) {
        const collisions = new ChroniclesCollisionMap(640, 320);
        for (const [x, y, width, height, fields] of scenario.rectangles)
            for (let row = y / 2; row < Math.min(collisions.height, (y + height) / 2); row++)
                for (let column = x / 8; column < (x + width) / 8; column++)
                    collisions.cells[row * collisions.width + column] = fields;
        const actor = new ChroniclesCreature(
            1,
            kinds[scenario.kind],
            160,
            74,
            scenario.facing ? 1 : -1,
            motions,
        );
        assert.deepEqual(snapshot(actor, true), scenario.initial);
        const sounds = [],
            contacts = [],
            frames = [];
        const samples = new Map(scenario.samples);
        const regionUpdates = new ChroniclesRegionUpdates(collisions, { unlimited: true });
        const terrainHash = createHash("sha256");
        const cellBytes = Buffer.alloc(collisions.cells.length * 4);
        let tick = 0;
        const world = {
            collisions,
            lemmings: [],
            regionUpdates,
            playEffect: (id) => sounds.push([tick, id]),
            contactSupport: (x, y) => contacts.push([tick, x, y]),
        };
        for (; tick < 160; tick++) {
            if (tick === scenario.hitTick) actor.hit(world.playEffect);
            regionUpdates.step();
            actor.update(world, motions);
            for (let cell = 0; cell < collisions.cells.length; cell++)
                cellBytes.writeUInt32LE(collisions.cells[cell], cell * 4);
            terrainHash.update(cellBytes);
            const actual = snapshot(actor);
            if (samples.has(tick))
                assert.deepEqual(actual, samples.get(tick), `scenario ${index}, tick ${tick}`);
            frames.push(actual);
        }
        assert.equal(
            createHash("sha256").update(JSON.stringify(frames)).digest("hex"),
            scenario.framesSha256,
            `scenario ${index} full trajectory`,
        );
        assert.equal(
            terrainHash.digest("hex"),
            scenario.terrainSha256,
            `scenario ${index} collision grid`,
        );
        assert.deepEqual(sounds, scenario.sounds, `scenario ${index} sounds`);
        assert.deepEqual(contacts, scenario.contacts, `scenario ${index} crumbling support`);
    }
});
