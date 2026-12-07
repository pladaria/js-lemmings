import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import lemmings from "../src/games/lemmings/configuration.mjs";
import xmas from "../src/games/xmas-1991/configuration.mjs";
import ohNo from "../src/games/oh-no-more-lemmings/configuration.mjs";
import xmas1992 from "../src/games/xmas-1992/configuration.mjs";
import holiday1993 from "../src/games/holiday-1993/configuration.mjs";
import holiday1994 from "../src/games/holiday-1994/configuration.mjs";
import { readArchive } from "../src/engines/classic/assets/archive.mjs";
import { loadLevel } from "../src/engines/classic/assets/levels.mjs";
import { AssetRepository } from "../src/engines/classic/assets/repository.mjs";
import { Lemming } from "../src/engines/classic/engine/lemming.mjs";
import { InteractionMap, Trigger } from "../src/engines/classic/engine/objects.mjs";
import { GameSession, SKILLS } from "../src/engines/classic/engine/session.mjs";
import { updateLemming } from "../src/engines/classic/engine/states.mjs";
import { Renderer } from "../src/engines/classic/graphics/renderer.mjs";
import { Terrain } from "../src/engines/classic/graphics/terrain.mjs";

// Independently decoded from the three DOS assignment dispatchers; see doc/skill-assignment.md.
const eligibility = [
    ["walking", [0, 1, 2, 3, 4, 5, 6, 7]],
    ["shrugging", [0, 1, 2, 3, 4, 5, 6, 7]],
    ["building", [0, 1, 2, 3, 5, 6, 7]],
    ["digging", [0, 1, 2, 3, 4, 5, 6]],
    ["bashing", [0, 1, 2, 3, 4, 6, 7]],
    ["mining", [0, 1, 2, 3, 4, 5, 7]],
    ["stepping", [0, 1, 2]],
    ["falling", [0, 1, 2]],
    ["floating", [0, 1, 2]],
    ["climbing", [0, 1, 2]],
    ["hoisting", [0, 1, 2]],
    ["blocking", [2]],
    ["drowning", [0, 1, 2]],
    ["exiting", [0, 1, 2]],
    ["frying", [0, 1]],
    ["ohno", [0, 1]],
    ["splatting", []],
    ["exploding", []],
];

for (const definition of [lemmings, xmas, ohNo, xmas1992, holiday1993, holiday1994]) {
    const repository = new AssetRepository(definition);
    repository.read = async (name) =>
        new Uint8Array(await readFile(new URL(name, definition.assetsURL)));
    const main = readArchive(await repository.read("main.dat"));
    const makeGame = async () => {
        const sounds = [];
        const game = await GameSession.create(repository, await loadLevel(repository, 0), main, {
            effect: (name) => sounds.push(name),
            stop() {},
        });
        game.terrain = new Terrain();
        for (let x = 16; x < 500; x++) game.terrain.set(x, 100, 8, true);
        const candidate = (state, x = 100, y = 100) => {
            game.interactions = new InteractionMap();
            game.skills.fill(20);
            sounds.length = 0;
            const lemming = new Lemming(0, x, y);
            lemming.state = state;
            return lemming;
        };
        return { game, sounds, candidate };
    };

    test(`${definition.id}: skill eligibility matches every DOS action state`, async () => {
        const { game, candidate } = await makeGame();
        for (const [state, allowed] of eligibility) {
            for (let skill = 0; skill < SKILLS.length; skill++) {
                const lemming = candidate(state);
                const accepted = allowed.includes(skill);
                assert.equal(game.assign(lemming, skill), accepted, `${state}: ${SKILLS[skill]}`);
                assert.equal(game.skills[skill], accepted ? 19 : 20);
            }
        }
    });

    test(`${definition.id}: builder can restart on every shrug frame, after all three warnings`, async () => {
        const { game, sounds, candidate } = await makeGame();
        const lemming = candidate("walking");
        assert.ok(game.assign(lemming, 4));
        const warnings = [];
        for (let tick = 1; tick <= 192; tick++) {
            sounds.length = 0;
            updateLemming(lemming, game);
            if (sounds.includes("builder-warning")) warnings.push(tick);
            if (tick < 192) {
                assert.equal(game.assign(lemming, 4), false, `Still building at tick ${tick}`);
                assert.equal(game.skills[4], 19);
            }
        }
        assert.deepEqual(warnings, [154, 170, 186]);
        assert.equal(lemming.state, "shrugging");
        assert.deepEqual([lemming.x, lemming.y, lemming.bricks], [124, 88, 0]);
        for (let frame = 0; frame < 8; frame++) {
            const restarting = candidate("shrugging", 124, 88);
            restarting.frame = frame;
            assert.ok(game.assign(restarting, 4), `Shrug frame ${frame}`);
            assert.deepEqual(
                [restarting.state, restarting.frame, restarting.bricks, restarting.x, restarting.y],
                ["building", 0, 12, 124, 88],
            );
            assert.equal(game.skills[4], 19);
        }
        assert.ok(game.assign(lemming, 4));
        for (let tick = 0; tick < 192; tick++) updateLemming(lemming, game);
        assert.equal(lemming.state, "shrugging");
        assert.deepEqual([lemming.x, lemming.y], [148, 76]);
        assert.ok(game.terrain.has(124, 87));
        for (let tick = 1; tick <= 8; tick++) {
            updateLemming(lemming, game);
            assert.equal(lemming.state, tick < 8 ? "shrugging" : "walking");
            assert.deepEqual([lemming.x, lemming.y], [148, 76]);
        }
    });

    test(`${definition.id}: builder headroom uses the previous action's sprite top`, async () => {
        const { game, candidate } = await makeGame();
        for (const [state, firstAllowedY] of [
            ["walking", 5],
            ["shrugging", 5],
            ["digging", 7],
            ["bashing", 5],
            ["mining", 8],
        ]) {
            assert.equal(game.assign(candidate(state, 100, firstAllowedY - 1), 4), false, state);
            assert.equal(game.skills[4], 20);
            assert.equal(game.assign(candidate(state, 100, firstAllowedY), 4), true, state);
            assert.equal(game.skills[4], 19);
        }
    });

    test(`${definition.id}: digging assignments respect steel, one-way walls and rejection sounds`, async () => {
        const { game, sounds, candidate } = await makeGame();
        for (const skill of [6, 7]) {
            const lemming = candidate("walking");
            game.interactions.rectangle({ x: 100, y: 100, width: 4, height: 4 }, Trigger.STEEL);
            const revision = game.terrain.revision;
            assert.equal(game.assign(lemming, skill), false);
            assert.equal(lemming.state, "walking");
            assert.equal(game.skills[skill], 20);
            assert.equal(game.terrain.revision, revision);
            assert.deepEqual(sounds, []);
        }
        for (const skill of [5, 6]) {
            for (const direction of [-1, 1]) {
                for (const type of [Trigger.STEEL, Trigger.ONE_WAY_LEFT, Trigger.ONE_WAY_RIGHT]) {
                    const lemming = candidate("walking");
                    lemming.direction = direction;
                    game.interactions.rectangle(
                        { x: 100 + direction * 8, y: 92, width: 4, height: 4 },
                        type,
                    );
                    const accepted =
                        (type === Trigger.ONE_WAY_LEFT && direction < 0) ||
                        (type === Trigger.ONE_WAY_RIGHT && direction > 0);
                    assert.equal(game.assign(lemming, skill), accepted);
                    assert.equal(game.skills[skill], accepted ? 19 : 20);
                    assert.deepEqual(
                        sounds,
                        accepted ? ["assign"] : type === Trigger.STEEL ? ["steel"] : [],
                    );
                }
            }
        }
    });

    test(`${definition.id}: bomber cannot restart its preparation, but can be assigned at an exit`, async () => {
        const { game, candidate } = await makeGame();
        const bomber = candidate("walking");
        assert.ok(game.assign(bomber, 2));
        assert.equal(game.assign(bomber, 2), false);
        for (let tick = 0; tick < 79; tick++) updateLemming(bomber, game);
        assert.equal(bomber.state, "ohno");
        assert.equal(bomber.bombTicks, null);
        assert.equal(game.assign(bomber, 2), false);
        assert.equal(game.skills[2], 19);
        for (let tick = 0; tick < 16; tick++) updateLemming(bomber, game);
        assert.equal(bomber.state, "exploding");
        const exiting = candidate("exiting");
        assert.ok(game.assign(exiting, 2));
        const saved = game.saved;
        for (let tick = 0; tick < 8; tick++) updateLemming(exiting, game);
        assert.equal(exiting.alive, false);
        assert.equal(game.saved, saved + 1);
    });

    test(`${definition.id}: permanent abilities preserve this edition's shrug behavior`, async () => {
        const { game, candidate } = await makeGame();
        const lemming = candidate("shrugging");
        lemming.frame = 3;
        assert.ok(game.assign(lemming, 0));
        assert.equal(lemming.climber, true);
        assert.equal(game.assign(lemming, 0), false);
        assert.equal(lemming.frame, 3);
        if (definition.id === "lemmings") {
            assert.equal(lemming.state, "walking");
            assert.equal(lemming.animationState, "shrugging");
            updateLemming(lemming, game);
            assert.deepEqual([lemming.x, lemming.y, lemming.frame], [101, 100, 4]);
        } else {
            assert.equal(lemming.state, "shrugging");
            updateLemming(lemming, game);
            assert.deepEqual([lemming.x, lemming.y, lemming.frame], [100, 100, 4]);
        }
        assert.ok(game.assign(lemming, 4));
        assert.equal(lemming.animationState, null);
        const floater = candidate("shrugging");
        floater.frame = 3;
        assert.ok(game.assign(floater, 1));
        assert.equal(game.assign(floater, 1), false);
        updateLemming(floater, game);
        assert.deepEqual([floater.state, floater.x, floater.frame], ["shrugging", 100, 4]);
    });
}

test("the original's walking shrugs retain their gesture sprites until an action changes", () => {
    const lemming = new Lemming(0, 100, 100);
    lemming.state = "walking";
    lemming.animationState = "shrugging";
    lemming.frame = 3;
    const game = {
        view: 16,
        objects: [],
        entities: () => [lemming],
        select: () => null,
    };
    const red = { width: 1, height: 1, rgba: new Uint8ClampedArray([255, 0, 0, 255]) };
    const green = { width: 1, height: 1, rgba: new Uint8ClampedArray([0, 255, 0, 255]) };
    const renderer = Object.assign(Object.create(Renderer.prototype), {
        canvas: { width: 320, height: 200 },
        context: {},
        animationGame: game,
        animations: { walking: Array(18).fill(red), shrugging: Array(16).fill(green) },
        drawLandscape() {},
        hud() {},
        present() {},
    });
    renderer.game(game, { x: -100, y: -100 });
    const pixel = (90 * 320 + 76) * 4;
    assert.deepEqual(Array.from(renderer.surface.rgba.slice(pixel, pixel + 4)), [0, 255, 0, 255]);
    lemming.transition("walking", { interactions: new InteractionMap() });
    renderer.game(game, { x: -100, y: -100 });
    assert.deepEqual(Array.from(renderer.surface.rgba.slice(pixel, pixel + 4)), [255, 0, 0, 255]);
});
