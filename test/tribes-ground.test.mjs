import assert from "node:assert/strict";
import { test } from "node:test";
import {
    buildStairs,
    fallLemming,
    probeWalkingGround,
    recoverFromFall,
    shrugLemming,
    walkLemming,
} from "../src/engines/tribes/states/ground.mjs";

function fixture(has = () => false) {
    const lemming = {
        x: 100,
        y: 80,
        direction: 1,
        state: "walking",
        abilities: {},
        animation: { frame: 0, offsetX: -2 },
        walking: { turnedLastTick: false },
        building: { bricksLeft: 12 },
        fall: { distance: 0 },
        recovery: { loopsLeft: 1 },
    };
    const transitions = [];
    const world = {
        terrain: { has },
        audio: { playEffect: (id) => effects.push(id) },
        enter: (lemming, state) => {
            transitions.push(state);
            lemming.state = state;
        },
        catchNearbyChain: () => {},
        addInternalTerrain: (...args) => edits.push(args),
    };
    const effects = [];
    const edits = [];
    return { world, lemming, transitions, effects, edits };
}

test("walking probes five pixels upward, three downward and distinguishes walls from drops", () => {
    for (let rise = 1; rise <= 4; rise++) {
        const terrain = { has: (x, y) => y >= 80 - rise };
        assert.deepEqual(probeWalkingGround(terrain, 100, 80, 1), {
            x: 101,
            y: 80 - rise,
            kind: "ground",
        });
    }
    assert.equal(probeWalkingGround({ has: () => true }, 100, 80, 1).kind, "wall");
    assert.deepEqual(probeWalkingGround({ has: () => false }, 100, 80, -1), {
        x: 99,
        y: 83,
        kind: "drop",
    });
});

test("a wall turn keeps its original X and a second blocked step enters the stuck state", () => {
    const { world, lemming, transitions } = fixture(() => true);
    walkLemming(world, lemming);
    assert.equal(lemming.x, 100);
    assert.equal(lemming.direction, -1);
    assert.equal(lemming.animation.frame, ((100 - 2) & 7) | 8);
    walkLemming(world, lemming);
    assert.deepEqual(transitions, ["stuck"]);
    assert.equal(lemming.x, 98);
});

test("landing contact is counted at the 64/65 and 99/100 fall thresholds", () => {
    for (const [distance, state] of [
        [63, "walking"],
        [64, "stunned"],
        [98, "stunned"],
        [99, "splatting"],
    ]) {
        const { world, lemming, transitions } = fixture((x, y) => y === 81);
        lemming.fall.distance = distance;
        fallLemming(world, lemming);
        assert.equal(lemming.y, 81);
        assert.deepEqual(transitions, [state]);
    }
});

test("falling probes three pixels before deploying a floater, with parachuter priority", () => {
    const { world, lemming, transitions } = fixture();
    lemming.fall.distance = 13;
    lemming.abilities.floater = true;
    lemming.abilities.parachuter = true;
    fallLemming(world, lemming);
    assert.equal(lemming.y, 83);
    assert.equal(lemming.fall.distance, 16);
    assert.deepEqual(transitions, ["parachuting"]);
});

test("builder placement, warning, motion and final shrug use distinct original frames", () => {
    const { world, lemming, effects, edits, transitions } = fixture();
    lemming.state = "building";
    lemming.animation.offsetX = -8;
    lemming.building.bricksLeft = 3;
    lemming.animation.frame = 8;
    buildStairs(world, lemming);
    assert.deepEqual(edits, [[13, 0, 92, 79]]);
    assert.deepEqual(effects, []);
    buildStairs(world, lemming);
    assert.deepEqual(effects, [16]);
    lemming.animation.frame = 15;
    lemming.building.bricksLeft = 1;
    buildStairs(world, lemming);
    assert.equal(lemming.x, 102);
    assert.equal(lemming.y, 79);
    assert.deepEqual(transitions, ["builderShrug"]);
});

test("builder ceiling obstruction turns at the tested column without consuming a brick", () => {
    const { world, lemming, transitions } = fixture((x, y) => x === 101 && y === 78);
    lemming.animation.frame = 15;
    buildStairs(world, lemming);
    assert.equal(lemming.x, 101);
    assert.equal(lemming.y, 79);
    assert.equal(lemming.direction, -1);
    assert.equal(lemming.building.bricksLeft, 12);
    assert.deepEqual(transitions, ["walking"]);
});

test("shrug support checks and stun recovery follow their original wrap points", () => {
    const { world, lemming, transitions } = fixture(() => true);
    lemming.state = "builderShrug";
    lemming.animation.frame = 7;
    shrugLemming(world, lemming);
    assert.deepEqual(transitions, ["walking"]);
    lemming.animation.frame = 21;
    lemming.recovery.loopsLeft = 2;
    recoverFromFall(world, lemming);
    assert.equal(lemming.animation.frame, 8);
    assert.equal(lemming.recovery.loopsLeft, 1);
    lemming.animation.frame = 34;
    recoverFromFall(world, lemming);
    assert.deepEqual(transitions, ["walking", "walking"]);
    world.terrain.has = () => false;
    shrugLemming(world, lemming);
    assert.equal(transitions.at(-1), "falling");
});
