import assert from "node:assert/strict";
import { test } from "node:test";

import { readAnimations, readTerrainMasks } from "../src/engines/classic/assets/animations.mjs";
import { readArchive } from "../src/engines/classic/assets/archive.mjs";
import { loadLevel } from "../src/engines/classic/assets/levels.mjs";

import { createGame, main, repository, step } from "./helpers.mjs";

test("all 120 levels load original geometry, alternate headers and special graphics", async () => {
    const first = await loadLevel(repository, 0),
        tricky = await loadLevel(repository, 30);
    assert.equal(first.name, "Just dig!");
    assert.equal(first.total, 10);
    assert.equal(first.required, 1);
    assert.equal(tricky.name, "This should be a doddle!");
    assert.equal(tricky.total, 80);
    let special = 0;
    for (let i = 0; i < 120; i++) {
        const game = await createGame(i);
        special += Number(game.level.special !== 0);
        assert.ok(game.level.total > 0 && game.level.total <= 100);
        assert.ok(game.objects.some((o) => o.entrance));
        assert.ok(game.terrain.solid.some(Boolean));
        step(game, 250);
        assert.ok(game.released > 0, `Level ${i} releases lemmings`);
        for (const l of game.entities()) assert.ok(Number.isInteger(l.x) && Number.isInteger(l.y));
    }
    assert.equal(special, 4);
});
test("sprite stream and original skill masks decode completely", async () => {
    const game = await createGame(0),
        animations = readAnimations(main[0].data, game.palette),
        masks = readTerrainMasks(main[1].data);
    assert.equal(animations.walking.length, 18);
    assert.equal(animations.mining.length, 48);
    assert.equal(masks.bashing.length, 8);
    assert.equal(masks.exploding[0].height, 22);
    assert.ok(masks.exploding[0].pixels.some(Boolean));
});
test("resource corruption is rejected before use", async () => {
    const bytes = (await repository.read("main.dat")).slice();
    bytes[20] ^= 1;
    assert.throws(() => readArchive(bytes), /checksum/i);
});
