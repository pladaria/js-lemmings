import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesInventory } from "../src/engines/chronicles/inventory.mjs";
import { ChroniclesCollisionMap, CollisionField } from "../src/engines/chronicles/collision.mjs";
import { ChroniclesToolStack, ToolKind } from "../src/engines/chronicles/tools.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-inventory.json", import.meta.url)),
);

test("pickup lookup and reservations match 1,800 unchanged original DOS calls", () => {
    const digest = createHash("sha256");
    let count = 0;
    for (const kinds of reference.kinds)
        for (const reserved of reference.reserved)
            for (const held of reference.held)
                for (const excluded of reference.excluded)
                    for (const reserve of reference.reserve)
                        for (const [x, y] of reference.coordinates) {
                            const inventory = new ChroniclesInventory();
                            const tools = [...kinds, ToolKind.SWIM].map(
                                (kind) => new ChroniclesToolStack(kind),
                            );
                            // Fixture lists use explicit node order; placement inserts at the head.
                            for (let i = tools.length - 1; i >= 0; i--) {
                                const tool = tools[i];
                                inventory.place(tool, i < 3 ? 80 : 160, 58);
                                if (reserved & (1 << i)) tool.reservedBy = "other";
                            }
                            const candidate = inventory.find(x, y, {
                                held: held ? new ChroniclesToolStack(held) : null,
                                excluded: tools[excluded] ?? null,
                                reserveFor: reserve ? "actor" : null,
                            });
                            digest.update(
                                Uint8Array.from([
                                    candidate ? tools.indexOf(candidate) + 1 : 0,
                                    ...tools.map((tool) => Number(tool.reservedBy !== null)),
                                ]),
                            );
                            count++;
                        }
    assert.equal(count, reference.count);
    assert.equal(digest.digest("hex"), reference.resultSha256);
});

test("reservation ownership prevents double collection and merging caps uses at 255", () => {
    const inventory = new ChroniclesInventory();
    const tool = new ChroniclesToolStack(ToolKind.BRICK, 20);
    inventory.place(tool, 80, 58);
    const actor = { carriedTool: new ChroniclesToolStack(ToolKind.BRICK, 250) };
    const other = { carriedTool: null };
    assert.equal(inventory.find(80, 58, { reserveFor: actor }), tool);
    assert.equal(inventory.find(80, 58, { reserveFor: other }), null);
    assert.equal(inventory.take(other, tool), false);
    assert.equal(inventory.take(actor, tool), true);
    assert.equal(actor.carriedTool.quantity, 255);
    assert.equal(actor.carriedTool.holder, actor);
    assert.equal(tool.removed, true);
    assert.equal(inventory.take(actor, tool), false);
    assert.equal(inventory.find(80, 58), null);
});

test("dropping preserves grid snapping and makes the stack available only after landing", () => {
    const collisions = new ChroniclesCollisionMap(320, 160);
    const inventory = new ChroniclesInventory();
    const actor = { carriedTool: null };
    const tool = new ChroniclesToolStack(ToolKind.UMBRELLA);
    inventory.place(tool, 80, 58);
    assert.equal(inventory.take(actor, tool), true);
    assert.equal(inventory.drop(actor, 95, 61), tool);
    assert.equal(inventory.find(88, 58), null);
    assert.deepEqual(
        inventory.movingGroups.map(({ x, y }) => [x, y]),
        [[88, 58]],
    );
    inventory.stepGround(collisions, { gravity: false });
    assert.equal(inventory.find(88, 58), tool);
    assert.equal(actor.carriedTool, null);
    assert.equal(inventory.take(actor, tool), true);
    inventory.drop(actor, 7, 0);
    assert.equal(inventory.find(0, 0), null);
    inventory.stepGround(collisions, { gravity: false });
    assert.equal(inventory.find(0, 0), tool);
});

test("a newly placed or dropped tool becomes the first stack at its coordinates", () => {
    const inventory = new ChroniclesInventory();
    const brick = new ChroniclesToolStack(ToolKind.BRICK);
    const umbrella = new ChroniclesToolStack(ToolKind.UMBRELLA);
    inventory.place(brick, 80, 58);
    inventory.place(umbrella, 80, 58);
    assert.equal(inventory.find(80, 58), umbrella);
    assert.equal(inventory.find(80, 58, { held: brick }), null);
    const actor = { carriedTool: umbrella };
    inventory.removeFromGround(umbrella);
    inventory.drop(actor, 80, 60);
    inventory.stepGround(new ChroniclesCollisionMap(320, 160), { gravity: false });
    assert.equal(inventory.find(80, 58), umbrella);
});

test("removing a pickup retains overlapping stacks and the other collision layers", () => {
    const collisions = new ChroniclesCollisionMap(320, 160);
    const otherFields = 0x00202300;
    collisions.cells.fill(otherFields);
    const inventory = new ChroniclesInventory({
        onChange: ({ x, y }) => inventory.refreshCollisionColumn(collisions, x, y),
    });
    const first = new ChroniclesToolStack(ToolKind.BRICK);
    const second = new ChroniclesToolStack(ToolKind.UMBRELLA);
    for (const [tool, y] of [
        [first, 58],
        [second, 60],
    ]) {
        inventory.place(tool, 80, y);
        inventory.refreshCollisionColumn(collisions, 80, y);
    }
    inventory.take({ carriedTool: null }, first);
    assert.equal(collisions.at(80, 58), otherFields);
    for (let y = 60; y <= 66; y += 2)
        assert.equal(collisions.at(80, y), (otherFields | CollisionField.PICKUP) >>> 0);
    inventory.take({ carriedTool: null }, second);
    for (let y = 58; y <= 66; y += 2) assert.equal(collisions.at(80, y), otherFields);
});

const groundReference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-ground-tools.json", import.meta.url)),
);

test("ground tool grouping, gravity and collision fields match 10,200 original DOS updates", () => {
    let updates = 0;
    for (const scenario of groundReference.cases) {
        const collisions = new ChroniclesCollisionMap(
            groundReference.width,
            groundReference.height,
        );
        for (const [x, y, width, height, fields] of scenario.rectangles)
            for (let row = y / 2; row < (y + height) / 2; row++)
                for (let column = x / 8; column < (x + width) / 8; column++)
                    collisions.cells[row * collisions.width + column] = fields;
        const inventory = new ChroniclesInventory();
        const tools = scenario.tools.map(
            ({ kind, quantity }) => new ChroniclesToolStack(kind, quantity),
        );
        if (scenario.mode === "drop") inventory.drop({ carriedTool: tools[0] }, 87, 45);
        else if (["moving", "stacked", "overlap"].includes(scenario.mode)) {
            for (const [i, tool] of tools.entries())
                inventory.release(tool, scenario.tools[i].x, scenario.tools[i].y);
            if (scenario.mode === "stacked") {
                // The original reference initializes a valid group containing two tool stacks.
                inventory.movingGroups[0].tools.push(tools[1]);
                inventory.entries.get(tools[1]).moving = inventory.movingGroups[0];
                inventory.movingGroups.pop();
            }
        } else {
            for (const [i, tool] of tools.entries()) {
                const { x, y } = scenario.tools[i];
                inventory.place(tool, x, y);
                inventory.refreshCollisionColumn(collisions, x, y);
            }
            if (scenario.mode === "reserved") tools[0].reservedBy = "actor";
        }
        const snapshots = [];
        const terrain = createHash("sha256");
        const cells = Buffer.alloc(collisions.cells.length * 4);
        const effects = [];
        for (let tick = 0; tick < scenario.ticks; tick++) {
            inventory.stepGround(collisions, {
                gravity: scenario.gravity,
                paused: scenario.paused,
                supportChanged: tick === 0 || tick === 30,
                playEffect: (id) => effects.push([tick, id]),
            });
            const snapshot = {
                items: tools.map((tool) => {
                    const entry = inventory.entries.get(tool);
                    return [entry.x, entry.y, Number(tool.removed)];
                }),
                moving: inventory.movingGroups.map(({ tools: group }) =>
                    group.map((tool) => tools.indexOf(tool)),
                ),
                ground: [...inventory.groups].map((group) =>
                    group.map((tool) => tools.indexOf(tool)),
                ),
            };
            const sample = scenario.samples.find((sample) => sample.tick === tick);
            if (sample) {
                const { tick: sampleTick, ...expected } = sample;
                assert.deepEqual(snapshot, expected, `${scenario.mode} tick ${sampleTick}`);
            }
            snapshots.push(snapshot);
            collisions.cells.forEach((value, i) => cells.writeUInt32LE(value, i * 4));
            terrain.update(cells);
            updates++;
        }
        assert.equal(
            createHash("sha256").update(JSON.stringify(snapshots)).digest("hex"),
            scenario.framesSha256,
            JSON.stringify(scenario),
        );
        assert.equal(terrain.digest("hex"), scenario.terrainSha256);
        assert.deepEqual(effects, scenario.effects);
    }
    assert.equal(updates, 10200);
});
