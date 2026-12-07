import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";

import tables from "../src/games/lemmings/tables.generated.mjs";
import { Lemming } from "../src/engines/classic/engine/lemming.mjs";
import { InteractionMap } from "../src/engines/classic/engine/objects.mjs";
import { Renderer } from "../src/engines/classic/graphics/renderer.mjs";
import { Surface } from "../src/graphics/surface.mjs";

import { createGame, step } from "./helpers.mjs";

const palette = Array.from({ length: 16 }, (_, i) => [i * 17, 255 - i * 17, i * 7]);
const digest = (surface) => createHash("sha256").update(surface.rgba).digest("hex");

// Reference pixel hashes computed independently from the VGA image's raw tables.
// Each case contains explosion age, world origin, camera position and RGBA checksum.
const references = [
    [1, 176, 120, 16, "6bf3e5ec6fdbf9d666f843cfb732ea662f0829ab99128b520eb70c762a2c66ee"],
    [2, 176, 120, 16, "590ad94ddab34399606065bd97182141ba24e10f45d8b7917b8612d308c9b07c"],
    [11, 176, 120, 16, "5801480d9eb85766b789a7b52a39c6a0309b6c321545c5296201cf0d19ccf130"],
    [26, 176, 120, 16, "ecd5722abbeb834849331d90dfb647339da44428ead824c75fa0a96f220f4707"],
    [51, 176, 120, 16, "f5c70dcd05dbea7ba3f0f0c88f2f897632d5187b3723c287fc2b530ad9b673c5"],
    [11, 176, 120, 96, "ea0978c9a545005078279676c4215a4178b8b30da8b942b6519301b2feb49c00"],
    [1, 16, 5, 16, "94c8becad22ae9e161456c03aaf3ef73016cc8b9a284967f8772a604d2403871"],
    [1, 320, 159, 16, "89459fe1c7b8a2f22aee2b780c9b502bf61bd1e521288a648f5be32401a5e92e"],
];

test("explosion particles match the original positions, colors and playfield clipping", () => {
    assert.equal(tables.explosionFrames.length, 51);
    assert.equal(tables.explosionFrames[0].length, 80);
    assert.equal(tables.explosionFrames[50].length, 20);
    for (const [explosionAge, x, y, view, expected] of references) {
        const renderer = { surface: new Surface(320, 200), tables };
        Renderer.prototype.drawExplosionParticles.call(
            renderer,
            { explosionAge, x, y },
            { view, palette },
        );
        assert.equal(digest(renderer.surface), expected, `Particle frame ${explosionAge}`);
    }
});

test("the initial flash is followed by particles in the gameplay renderer", () => {
    const lemming = new Lemming(0, 176, 120);
    lemming.state = "exploding";
    const game = {
        view: 16,
        palette,
        objects: [],
        entities: () => [lemming],
        select: () => null,
        paused: false,
    };
    const renderer = Object.assign(Object.create(Renderer.prototype), {
        tables,
        canvas: { width: 320, height: 200 },
        context: {},
        animationGame: game,
        animations: {
            exploding: [{ width: 1, height: 1, rgba: new Uint8ClampedArray([255, 0, 0, 255]) }],
        },
        drawLandscape() {},
        hud() {},
        present() {},
    });
    const pointer = { x: -100, y: -100 };
    renderer.game(game, pointer);
    assert.deepEqual(
        Array.from(renderer.surface.rgba.slice((95 * 320 + 144) * 4, (95 * 320 + 144) * 4 + 4)),
        [255, 0, 0, 255],
    );

    lemming.explosionAge = 1;
    renderer.game(game, pointer);
    assert.equal(digest(renderer.surface), references[0][4]);
    lemming.explosionAge = 2;
    renderer.game(game, pointer);
    assert.equal(digest(renderer.surface), references[1][4]);
});

test("pause freezes particles and explosions expire after frame 51", async () => {
    const game = await createGame(0);
    const lemming = new Lemming(0, 176, 120);
    game.lemmings.push(lemming);
    game.interactions = new InteractionMap();
    for (let y = 106; y < 128; y++) {
        for (let x = 168; x < 184; x++) game.terrain.set(x, y, 8, true);
    }
    const sounds = [];
    game.audio.effect = (name) => sounds.push(name);
    lemming.transition("exploding", game);
    const before = game.terrain.revision;
    game.tick();
    assert.equal(lemming.explosionAge, 1);
    assert.ok(game.terrain.revision > before);
    const crater = game.terrain.revision;

    game.paused = true;
    step(game, 100);
    assert.equal(lemming.explosionAge, 1);
    assert.equal(lemming.alive, true);
    game.paused = false;
    step(game, 50);
    assert.equal(lemming.explosionAge, 51);
    assert.equal(lemming.alive, true);
    assert.equal(game.terrain.revision, crater);
    game.tick();
    assert.equal(lemming.alive, false);
    assert.equal(sounds.filter((name) => name === "explode").length, 1);
});
