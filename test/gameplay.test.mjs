import assert from "node:assert/strict";
import { test } from "node:test";

import { Lemming } from "../src/engines/classic/engine/lemming.mjs";
import { InteractionMap, Trigger } from "../src/engines/classic/engine/objects.mjs";
import { updateLemming } from "../src/engines/classic/engine/states.mjs";
import { Terrain } from "../src/engines/classic/graphics/terrain.mjs";

import { createGame, step } from "./helpers.mjs";

const sandbox = async () => {
    const game = await createGame(0);
    game.terrain = new Terrain();
    game.interactions = new InteractionMap();
    for (let x = 16; x < 500; x++) game.terrain.set(x, 100, 8, true);
    game.skills.fill(20);
    return game;
};
test("first release and intervals follow the original integer countdowns", async () => {
    const game = await createGame(0);
    step(game, 53);
    assert.equal(game.released, 0);
    game.tick();
    assert.equal(game.released, 1);
    step(game, 27);
    assert.equal(game.released, 1);
    game.tick();
    assert.equal(game.released, 2);
    game.changeRate(100);
    assert.equal(game.releaseRate, 99);
    game.changeRate(-100);
    assert.equal(game.releaseRate, 50);
});
test("Fun 1 can be solved with the original digger skill and terrain", async () => {
    const game = await createGame(0);
    step(game, 70);
    assert.equal(game.assign(game.entities()[0], 7), true);
    assert.equal(game.skills[7], 9);
    for (let i = 0; i < 2000 && !game.ended; i++) game.tick();
    assert.equal(game.ended, true);
    assert.equal(game.saved, 10);
    assert.equal(game.percent, 100);
    assert.equal(game.passed, true);
});
test("pause freezes simulation, spawn counters and the level clock", async () => {
    const game = await createGame(0);
    step(game, 70);
    game.paused = true;
    const snapshot = JSON.stringify(game.lemmings),
        time = game.remaining,
        count = game.tickCount,
        spawn = game.spawnCountdown;
    step(game, 100);
    assert.equal(JSON.stringify(game.lemmings), snapshot);
    assert.equal(game.remaining, time);
    assert.equal(game.tickCount, count);
    assert.equal(game.spawnCountdown, spawn);
});
test("fall distance 60 survives; 61 produces a splat", async () => {
    for (const [distance, state] of [
        [60, "walking"],
        [61, "splatting"],
    ]) {
        const game = await sandbox(),
            l = new Lemming(0, 100, 100);
        l.fallDistance = distance;
        updateLemming(l, game);
        assert.equal(l.state, state);
    }
});
test("permanent skills cannot be charged twice and allow an athlete", async () => {
    const game = await sandbox(),
        l = new Lemming(0, 100, 100);
    l.state = "walking";
    assert.equal(game.assign(l, 0), true);
    assert.equal(game.assign(l, 0), false);
    assert.equal(game.assign(l, 1), true);
    assert.equal(l.climber && l.floater, true);
    assert.equal(game.skills[0], 19);
});
test("blockers restore the interaction cells when the ground disappears", async () => {
    const game = await sandbox(),
        l = new Lemming(0, 100, 100);
    l.state = "walking";
    assert.equal(game.assign(l, 3), true);
    assert.equal(game.interactions.at(96, 96).type, Trigger.TURN_LEFT);
    game.terrain.set(100, 100, 0, false);
    updateLemming(l, game);
    assert.equal(l.state, "walking");
    assert.equal(game.interactions.at(96, 96).type, Trigger.NONE);
});
test("builders place twelve six-pixel bricks before shrugging", async () => {
    const game = await sandbox(),
        l = new Lemming(0, 100, 100);
    l.state = "walking";
    assert.ok(game.assign(l, 4));
    for (let i = 0; i < 192; i++) updateLemming(l, game);
    assert.equal(l.bricks, 0);
    assert.equal(l.state, "shrugging");
    assert.equal(l.x, 124);
    assert.equal(l.y, 88);
    assert.ok(game.terrain.has(100, 99));
});
test("steel rejects a digger without consuming stock", async () => {
    const game = await sandbox(),
        l = new Lemming(0, 100, 100);
    l.state = "walking";
    game.interactions.rectangle({ x: 100, y: 100, width: 4, height: 4 }, Trigger.STEEL);
    assert.equal(game.assign(l, 7), false);
    assert.equal(game.skills[7], 20);
});
test("bombers keep the original countdown and preparation animation", async () => {
    const game = await sandbox(),
        l = new Lemming(0, 100, 100);
    l.state = "blocking";
    assert.equal(game.assign(l, 2), true);
    for (let n = 0; n < 78; n++) updateLemming(l, game);
    assert.equal(l.bombTicks, 1);
    updateLemming(l, game);
    assert.equal(l.state, "ohno");
    for (let n = 0; n < 16; n++) updateLemming(l, game);
    assert.equal(l.state, "exploding");
});

test("climbers enter the climb state at a wall and floaters open during a fall", async () => {
    const game = await sandbox();
    const climber = new Lemming(0, 100, 100);
    climber.state = "walking";
    climber.climber = true;
    for (let y = 80; y <= 100; y++) game.terrain.set(101, y, 8, true);
    updateLemming(climber, game);
    assert.equal(climber.state, "climbing");
    const floater = new Lemming(1, 200, 30);
    floater.floater = true;
    floater.fallDistance = 18;
    updateLemming(floater, game);
    assert.equal(floater.state, "floating");
    updateLemming(floater, game);
    assert.equal(floater.y, 33);
});

test("bashers and miners apply their original terrain masks during a swing", async () => {
    for (const [skill, state, ticks] of [
        [5, "bashing", 5],
        [6, "mining", 2],
    ]) {
        const game = await sandbox();
        for (let y = 70; y <= 100; y++) {
            for (let x = 90; x < 130; x++) game.terrain.set(x, y, 8, true);
        }
        const lemming = new Lemming(0, 100, 100);
        lemming.state = "walking";
        assert.equal(game.assign(lemming, skill), true);
        assert.equal(lemming.state, state);
        const before = game.terrain.solid.reduce((sum, pixel) => sum + pixel, 0);
        for (let n = 0; n < ticks; n++) updateLemming(lemming, game);
        assert.ok(game.terrain.solid.reduce((sum, pixel) => sum + pixel, 0) < before);
        assert.equal(game.skills[skill], 19);
    }
});
