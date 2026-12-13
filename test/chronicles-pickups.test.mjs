import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesCollisionMap } from "../src/engines/chronicles/collision.mjs";
import { ChroniclesInventory } from "../src/engines/chronicles/inventory.mjs";
import { queueNearbyPickup } from "../src/engines/chronicles/physics/pickups.mjs";
import { LemmingCommand as Command } from "../src/engines/chronicles/lemming-states.mjs";
import { ChroniclesToolStack, ToolKind } from "../src/engines/chronicles/tools.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-pickups.json", import.meta.url)),
);
const commandIds = new Map([
    [null, 0],
    [Command.SETTLE_FOR_PICKUP, 28],
    [Command.TAKE_AHEAD, 46],
    [Command.TAKE_HERE, 47],
]);
const commands = new Map([...commandIds].map(([key, value]) => [value, key]));

test("pickup scheduling matches 3,456 original DOS calls without substitutions", () => {
    const digest = createHash("sha256");
    let count = 0;
    for (const right of [false, true])
        for (const category of reference.categories)
            for (const pose of reference.poses)
                for (const command of reference.commands)
                    for (const held of reference.tools)
                        for (const placement of reference.placements)
                            for (const locked of reference.reserved) {
                                const collisions = new ChroniclesCollisionMap(320, 160);
                                const inventory = new ChroniclesInventory();
                                const tools = [ToolKind.BRICK, ToolKind.UMBRELLA].map(
                                    (kind) => new ChroniclesToolStack(kind),
                                );
                                tools.forEach((tool, i) => {
                                    const x = i === 0 ? 80 : right ? 88 : 72;
                                    inventory.place(tool, x, 58);
                                    if (locked & (1 << i)) tool.reservedBy = "other";
                                    if (placement & (1 << i))
                                        for (let row = 29; row < 33; row++)
                                            collisions.cells[row * collisions.width + x / 8] =
                                                0x80000000;
                                });
                                const actor = {
                                    origin: { x: 80, y: 64 },
                                    direction: right ? 1 : -1,
                                    motion: { category, pose },
                                    command: commands.get(command),
                                    pendingPickup: null,
                                    previousPickup: null,
                                    carriedTool: held ? new ChroniclesToolStack(held) : null,
                                };
                                queueNearbyPickup(actor, collisions, inventory);
                                digest.update(
                                    Uint8Array.from([
                                        commandIds.get(actor.command),
                                        tools.indexOf(actor.pendingPickup) + 1,
                                        ...tools.map((tool) => Number(tool.reservedBy !== null)),
                                    ]),
                                );
                                count++;
                            }
    assert.equal(count, reference.count);
    assert.equal(digest.digest("hex"), reference.resultSha256);
});
