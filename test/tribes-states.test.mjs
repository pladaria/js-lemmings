import assert from "node:assert/strict";
import { test } from "node:test";
import tables from "../src/games/lemmings-2/tables.generated.mjs";
import { TribesLemming } from "../src/engines/tribes/lemming.mjs";
import { climbWall, floatDown } from "../src/engines/tribes/states/climbing.mjs";
import { buildPlatform, stackBricks } from "../src/engines/tribes/states/construction.mjs";
import {
    bashHorizontally,
    digDown,
    mineDiagonally,
} from "../src/engines/tribes/states/excavation.mjs";
import { explodeClassic } from "../src/engines/tribes/states/special.mjs";

function fixture(has = () => false) {
    const lemming = new TribesLemming(0, 100, 80);
    Object.assign(lemming.animation, { offsetX: -8, offsetY: -13 });
    lemming.building.bricksLeft = 12;
    const transitions = [];
    const edits = [];
    const effects = [];
    const simulation = {
        tables,
        terrain: { has, cellAt: () => null },
        audio: { playEffect: (id) => effects.push(id) },
        addInternalTerrain: (...args) => edits.push(["add", ...args]),
        removeMaskedTerrain: (...args) => edits.push(["remove", ...args]),
        enter: (lemming, state) => {
            lemming.state = state;
            transitions.push(state);
        },
        remove: (lemming) => {
            lemming.active = false;
        },
    };
    return { simulation, lemming, transitions, edits, effects };
}

test("digging cuts every eighth update and accepts support only at X through X+4", () => {
    const { simulation, lemming, transitions, edits } = fixture((x, y) => x === 104 && y === 81);
    for (let tick = 0; tick < 7; tick++) digDown(simulation, lemming);
    assert.deepEqual(edits, []);
    digDown(simulation, lemming);
    assert.deepEqual(edits, [["remove", 7, 0, 92, 78]]);
    assert.equal(lemming.y, 81);
    assert.deepEqual(transitions, []);
    simulation.terrain.has = (x) => x === 96;
    for (let tick = 0; tick < 8; tick++) digDown(simulation, lemming);
    assert.equal(lemming.y, 82);
    assert.deepEqual(transitions, ["falling"]);
});

test("steel stops excavation after the cut and excludes decorative steel cells", () => {
    const { simulation, lemming, transitions, edits, effects } = fixture();
    simulation.terrain.cellAt = () => {
        assert.equal(edits.length, 1);
        return { flags: 0x1000 };
    };
    lemming.animation.frame = 7;
    digDown(simulation, lemming);
    assert.equal(lemming.y, 80);
    assert.deepEqual(transitions, ["walking"]);
    assert.deepEqual(effects, [6]);
    simulation.terrain.cellAt = () => ({ flags: 0x5000 });
    lemming.animation.frame = 7;
    digDown(simulation, lemming);
    assert.equal(lemming.y, 81);
    assert.equal(transitions.at(-1), "falling");
});

test("basher mask phases mirror while only frame five tests for an empty wall", () => {
    for (const direction of [-1, 1]) {
        const { simulation, lemming, edits, transitions } = fixture((x, y) => y >= 80);
        lemming.direction = direction;
        lemming.animation.frame = 1;
        bashHorizontally(simulation, lemming);
        assert.deepEqual(edits[0], ["remove", 5, direction < 0 ? 4 : 0, 92 + direction, 61]);
        lemming.animation.frame = 20;
        bashHorizontally(simulation, lemming);
        assert.deepEqual(transitions, []);
        lemming.animation.frame = 4;
        bashHorizontally(simulation, lemming);
        assert.deepEqual(transitions, ["walking"]);
    }
});

test("a basher probes its current foot before descending up to three pixels", () => {
    for (const [support, expectedY, expectedState] of [
        [80, 80, null],
        [82, 82, null],
        [83, 83, "falling"],
    ]) {
        const { simulation, lemming, transitions } = fixture((x, y) => y === support);
        lemming.animation.frame = 10;
        bashHorizontally(simulation, lemming);
        assert.equal(lemming.x, 101);
        assert.equal(lemming.y, expectedY);
        assert.deepEqual(transitions, expectedState ? [expectedState] : []);
    }
});

test("mining has separate cutting, vertical and horizontal phases", () => {
    const { simulation, lemming, edits, transitions } = fixture(() => true);
    lemming.direction = -1;
    mineDiagonally(simulation, lemming);
    assert.deepEqual(edits[0], ["remove", 2, 2, 92, 64]);
    mineDiagonally(simulation, lemming);
    assert.deepEqual(edits[1], ["remove", 2, 3, 91, 65]);
    mineDiagonally(simulation, lemming);
    assert.equal(lemming.x, 98);
    assert.equal(lemming.y, 81);
    lemming.animation.frame = 14;
    mineDiagonally(simulation, lemming);
    assert.equal(lemming.x, 96);
    assert.equal(lemming.y, 81);
    lemming.animation.frame = 23;
    mineDiagonally(simulation, lemming);
    assert.equal(lemming.y, 82);
    assert.deepEqual(transitions, []);
    simulation.terrain.has = () => false;
    lemming.animation.frame = 14;
    mineDiagonally(simulation, lemming);
    assert.equal(transitions.at(-1), "falling");
});

test("climbers detect ledges at the original height and fall away from ceilings", () => {
    const { simulation, lemming, transitions } = fixture(() => false);
    climbWall(simulation, lemming);
    assert.equal(lemming.y, 73);
    assert.deepEqual(transitions, ["climbingOver"]);
    lemming.y = 80;
    lemming.animation.frame = 3;
    simulation.terrain.has = (x, y) => x === 99 && y === 71;
    climbWall(simulation, lemming);
    assert.equal(lemming.x, 98);
    assert.equal(lemming.y, 79);
    assert.equal(lemming.direction, -1);
    assert.equal(transitions.at(-1), "falling");
});

test("floaters have the original opening rise and repeat only phases eight through fifteen", () => {
    const { simulation, lemming, transitions } = fixture();
    for (let tick = 0; tick < 4; tick++) floatDown(simulation, lemming);
    assert.equal(lemming.y, 92);
    floatDown(simulation, lemming);
    assert.equal(lemming.y, 91);
    floatDown(simulation, lemming);
    assert.equal(lemming.y, 91);
    for (let tick = 0; tick < 10; tick++) floatDown(simulation, lemming);
    assert.equal(lemming.fall.cycle, 8);
    assert.equal(lemming.y, 109);
    simulation.terrain.has = () => true;
    floatDown(simulation, lemming);
    assert.equal(lemming.y, 109);
    assert.deepEqual(transitions, ["walking"]);
});

test("a complete stacker cycle places two bricks, rises four pixels and turns twice", () => {
    const { simulation, lemming, edits } = fixture();
    for (let tick = 0; tick < 32; tick++) stackBricks(simulation, lemming);
    assert.deepEqual(edits, [
        ["add", 3, 0, 93, 74],
        ["add", 3, 1, 93, 72],
    ]);
    assert.equal(lemming.x, 100);
    assert.equal(lemming.y, 76);
    assert.equal(lemming.direction, 1);
    assert.equal(lemming.building.bricksLeft, 10);
});

test("platformers place twelve bricks, warn three times and use their own final shrug", () => {
    const { simulation, lemming, edits, effects, transitions } = fixture();
    lemming.building.bricksLeft = 11;
    for (let tick = 0; tick < 198; tick++) buildPlatform(simulation, lemming);
    assert.equal(edits.length, 12);
    assert.deepEqual(edits[0], ["add", 4, 0, 96, 72]);
    assert.deepEqual(edits[1], ["add", 4, 0, 100, 72]);
    assert.equal(lemming.x, 149);
    assert.equal(lemming.y, 78);
    assert.deepEqual(effects, [16, 16, 16]);
    assert.deepEqual(transitions, ["platformerShrug"]);
});

test("Classic explosions cut on frame fifteen and retain particles through frame 68", () => {
    const { simulation, lemming, edits, effects } = fixture(() => true);
    for (let tick = 0; tick < 15; tick++) explodeClassic(simulation, lemming);
    assert.deepEqual(edits, []);
    explodeClassic(simulation, lemming);
    assert.deepEqual(edits, [["remove", 8, 0, 92, 66]]);
    assert.deepEqual(effects, [9]);
    assert.equal(lemming.animation.hidden, true);
    for (let tick = 0; tick < 52; tick++) explodeClassic(simulation, lemming);
    assert.equal(lemming.animation.frame, 68);
    assert.equal(lemming.active, true);
    explodeClassic(simulation, lemming);
    assert.equal(lemming.active, false);
});
