import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import xmas1992 from "../src/games/xmas-1992/configuration.mjs";
import holiday1993 from "../src/games/holiday-1993/configuration.mjs";
import holiday1994 from "../src/games/holiday-1994/configuration.mjs";
import { readArchive } from "../src/engines/classic/assets/archive.mjs";
import { readAnimations } from "../src/engines/classic/assets/animations.mjs";
import { AssetRepository } from "../src/engines/classic/assets/repository.mjs";
import { loadLevel } from "../src/engines/classic/assets/levels.mjs";
import { GameSession } from "../src/engines/classic/engine/session.mjs";
import { AccessCodes } from "../src/engines/classic/engine/codes.mjs";
import { AdlibBank } from "../src/engines/classic/audio/bank.mjs";
import { AdlibPlayer } from "../src/engines/classic/audio/player.mjs";
import { AdlibSequencer } from "../src/engines/classic/audio/sequencer.mjs";
import { Renderer } from "../src/engines/classic/graphics/renderer.mjs";
import { withClassicApp } from "./classic-app-helper.mjs";

const editions = [
    {
        definition: xmas1992,
        names: [
            "Jingle Lemming",
            "Happy Holidays Mr Lemming!",
            "A Lemming Holiday",
            "The North Poles",
        ],
        channels: [5, 5, 3],
    },
    {
        definition: holiday1993,
        names: [
            "Climbing to the Top!",
            "Floating Lemming Flurry",
            "Holiday Mining",
            "Lemming Tracks in the Snow!",
            "Christmas South of the Equator",
            "Lemming Snowfall",
            "Lemming Snowjourn",
            "Vacation in Gemland",
            "A Block from Home",
            "32 Lemmings Below Zero",
            "At Home in a Cave",
            "Presents of Mind",
            "Yo-yo Lem-lem",
            "Marshmallow Land",
            "Head for the Hills!",
            "The Long Way Around",
            "Oogilemming!",
            "Lemmings Up High",
            "Check Your Hints!",
            "Santus Lemmingus",
            "It Came Upon a Lemnight Clear",
            "A Single Lemming...",
            "Break on through...",
            "Presents of Mind II",
            "Lemmings...The Motion Picture",
            "The Wrath of Lem",
            "The Search for Lem",
            "The Voyage Home...",
            "The Final Frontier",
            "The Undiscovered Country",
            "The Needs of the Many...",
            "The Next Lemeration",
        ],
        channels: [5, 5, 3],
    },
];
editions.push({
    definition: holiday1994,
    names: [
        "Chains of Command",
        "Ski Jump!",
        "CindyLand",
        "Separate Ways",
        "Lemming Reunification",
        "The Land of the Bizarre",
        "Happy New Year!",
        "Division Bell",
        "Quest for Kieran",
        "Four Play",
        "Maybe not such a doddle",
        "It's Boxing Day!",
        "2 Minutes before midnight",
        "Happy New Year II!",
        "Plethora of Presents",
        "Up on the Rooftops",
        "Go Thataway!",
        "Break On Through",
        "And a Happy New Year!",
        "Lemmintaschen?",
        "Get the Point?",
        "Surprise Package?",
        "Steel Ice Span",
        "Sir Edmund Hilemming",
        "Up, up, and away!",
        "Lemmy in the cold, cold ground",
        "Emmings!  (No L)",
        "Merry Christmaze",
        "Polar Expedition",
        "Rendezvous II",
        "Steel Block Party",
        "Peak of Performance",
        ...editions[1].names,
    ],
    channels: [6, 6, 6, 6, 6, 6],
});

for (const { definition, names, channels } of editions) {
    const repository = new AssetRepository(definition);
    repository.read = async (name) =>
        new Uint8Array(await readFile(new URL(name, definition.assetsURL)));
    const main = readArchive(await repository.read("main.dat"));
    const bank = new AdlibBank(await repository.read("adlib.dat"), definition.audio.bank);
    const count = definition.ratings.reduce((sum, rating) => sum + rating.levels, 0);
    if (definition.greeting)
        test(`${definition.id}: the original VGA welcome precedes the menu once per session`, async () => {
            await withClassicApp(
                definition,
                async ({ app, settle, pointer }) => {
                    assert.equal(app.screen, "greeting");
                    const messages = [];
                    app.renderer.text = (message, x, y) => messages.push({ message, x, y });
                    app.renderScreen(0);
                    assert.ok(
                        messages.some(
                            ({ message, x, y }) =>
                                message.includes(`special ${definition.id.slice(-4)} Holiday`) &&
                                x === 0 &&
                                y === (definition.id === "holiday-1993" ? 48 : 32),
                        ),
                    );
                    assert.ok(
                        messages.some(
                            ({ message, y }) =>
                                message.trim() === "Press a key to continue" && y === 320,
                        ),
                    );
                    if (definition.id === "holiday-1993")
                        app.onKey({ key: "Escape", code: "Escape", preventDefault() {} });
                    else pointer("pointerdown", 100, 100, { button: 2, buttons: 2 });
                    settle();
                    assert.equal(app.screen, "menu");
                    await app.preview(0);
                    settle();
                    app.setScreen("menu");
                    settle();
                    assert.equal(app.screen, "menu");
                },
                { skipGreeting: false },
            );
        });

    test(`${definition.id}: positioned text retains the DOS masked and opaque glyph modes`, () => {
        const renderer = new Renderer({ getContext: () => ({}) }, main, definition);
        const background = [13, 57, 91];
        const glyph = definition.menu.fontOffset + ("A".charCodeAt(0) - 33) * 96;
        for (const mode of [0, 2, 8]) {
            renderer.begin(32, 16).rect(0, 0, 32, 16, background);
            renderer.records([{ x: 0, y: 0, color: mode, text: "A " }]);
            for (let y = 0; y < 16; y++) {
                for (let x = 0; x < 32; x++) {
                    let expected = background;
                    if (x < 16) {
                        const pixel = y * 16 + x;
                        const byte = pixel >>> 3,
                            bit = 128 >>> (pixel & 7);
                        let index = 0;
                        for (let plane = 0; plane < 3; plane++)
                            if (renderer.menuData[glyph + plane * 32 + byte] & bit)
                                index |= 1 << plane;
                        if (mode !== 0 || index & 4) expected = renderer.menuPalette[index];
                    }
                    const start = (y * 32 + x) * 4;
                    assert.deepEqual(Array.from(renderer.surface.rgba.slice(start, start + 4)), [
                        ...expected,
                        255,
                    ]);
                }
            }
        }
    });

    test(`${definition.id}: original VGA resources, every level and bounded access codes`, async () => {
        assert.equal(count, names.length);
        const codes = new AccessCodes(definition.tables.codeSeed, count);
        const resources = ["main.dat", "adlib.dat"];
        if (definition.greeting) resources.push("greet.dat");
        for (let file = 0; file < Math.ceil(count / 8); file++)
            resources.push(`level${String(file).padStart(3, "0")}.dat`);
        for (const style of definition.graphics.styles)
            resources.push(`ground${style}o.dat`, `vgagr${style}.dat`);
        for (const name of resources) {
            const original = new URL(
                `../dos/${definition.id}/${name.toUpperCase()}`,
                import.meta.url,
            );
            assert.deepEqual(await repository.read(name), new Uint8Array(await readFile(original)));
        }
        for (let index = 0; index < count; index++) {
            const level = await loadLevel(repository, index);
            assert.equal(level.name, names[index]);
            assert.ok(definition.graphics.styles.includes(level.style));
            const game = await GameSession.create(repository, level, main, {
                effect() {},
                stop() {},
            });
            assert.ok(game.terrain.solid.some(Boolean));
            assert.ok(readAnimations(main[0].data, game.palette).building.length === 32);
            for (let tick = 0; tick < 250; tick++) game.tick();
            assert.ok(game.released > 0);
            assert.ok(game.entities().every((lemming) => Number.isInteger(lemming.x)));
            for (let variant = 0; variant < 16; variant++)
                assert.deepEqual(codes.decode(codes.encode(index, 100, variant)), {
                    level: index,
                    variant,
                });
        }
        await assert.rejects(loadLevel(repository, count), RangeError);
        assert.throws(() => codes.encode(count), RangeError);
    });

    test(`${definition.id}: all original AdLib songs loop and all effects synthesize`, () => {
        assert.deepEqual(
            bank.songs.map((song) => song.channelLists.length),
            channels,
        );
        for (let song = 1; song <= channels.length; song++) {
            let notes = 0;
            const sequencer = new AdlibSequencer(bank, (register, value) => {
                if (register >= 0xb0 && register <= 0xb8 && value & 32) notes++;
            });
            sequencer.playSong(song);
            for (let tick = 0; tick < 20000; tick++) sequencer.tick();
            assert.ok(notes > 100);
            assert.ok(sequencer.channels.some((channel) => channel.active));
        }
        for (let effect = 1; effect <= 18; effect++) {
            const player = new AdlibPlayer(bank, 24000);
            player.command({ type: "effect", id: effect });
            const samples = new Float32Array(12000);
            player.render(samples);
            assert.ok(samples.every(Number.isFinite));
            assert.ok(samples.some((sample) => Math.abs(sample) > 0.00001));
        }
    });

    test(`${definition.id}: own menus, shared improvements, final retry and completion flow`, async () => {
        await withClassicApp(definition, async ({ app, settle, pointer, storage }) => {
            assert.equal(app.screen, "menu");
            for (let rating = 0; rating < definition.ratings.length; rating++) {
                app.renderScreen(0);
                assert.equal(app.rating, rating);
                assert.equal(app.levelIndex, rating * definition.ratings[0].levels);
                if (definition.tables.ratings.length)
                    assert.ok(
                        app.renderer
                            .asset(definition.tables.ratings[rating], 72, 27)
                            .rgba.some(Boolean),
                    );
                app.changeRating(1);
            }
            await app.preview(0);
            settle();
            assert.equal(app.game.level.name, names[0]);
            app.setScreen("game");
            settle();
            app.game.view = 400;
            pointer("wheel", 100, 100, { deltaY: 120 });
            assert.equal(app.game.view, 432);
            pointer("pointerdown", 100, 100, { button: 1, buttons: 4 });
            pointer("pointermove", 99, 100, { buttons: 4 });
            pointer("pointerup", 99, 100, { button: 1 });
            assert.equal(app.game.view, 433);
            pointer("pointerdown", 100, 100, { button: 2, buttons: 2 });
            assert.equal(app.fastForwardPointer, 1);
            pointer("pointerup", 100, 100, { button: 2 });
            assert.equal(app.fastForwardPointer, null);
            assert.equal(app.audio.track, 1);
            for (const song of [2, 3, 1]) {
                app.game.saved = app.game.level.total;
                app.finish();
                settle();
                await app.next();
                settle();
                app.setScreen("game");
                settle();
                assert.equal(app.audio.track, song);
            }
            await app.preview(count - 1);
            settle();
            app.finish();
            settle();
            assert.equal(app.screen, "results");
            await app.next();
            settle();
            assert.equal(app.game.level.index, count - 1);
            app.game.saved = app.game.level.total;
            app.finish();
            settle();
            assert.equal(app.screen, "results");
            assert.equal(app.levelIndex, 0);
            const text = [];
            app.renderer.text = (message) => text.push(message);
            app.renderScreen(0);
            assert.ok(text.some((line) => line.startsWith("CONGRATULATIONS")));
            await app.next();
            settle();
            assert.equal(app.screen, "preview");
            assert.equal(app.game.level.index, 0);
            assert.ok(storage.has(`js-lemmings.progress.${definition.id}`));
            assert.ok(!storage.has("js-lemmings.progress.lemmings"));
        });
    });
}

test("Holiday 1994 preserves the Hail/Flurry interlude, retry quirk and independent music cycle", async () => {
    await withClassicApp(holiday1994, async ({ app, settle, storage }) => {
        assert.deepEqual(holiday1994.tables.musicOrder, [1, 2, 3]);
        assert.equal(holiday1994.audio.bank.songCount, 6);
        await app.preview(31);
        settle();
        assert.equal(app.game.level.name, "Peak of Performance");
        app.finish();
        settle();
        const messages = [];
        const text = app.renderer.text.bind(app.renderer);
        app.renderer.text = (message, x, y, options) => {
            messages.push({ message, x, y, opaque: options?.opaque });
            text(message, x, y, options);
        };
        const render = () => {
            messages.length = 0;
            app.renderScreen(0);
        };
        render();
        assert.ok(!messages.some(({ message }) => message.includes("all of the new 1994")));
        await app.next();
        settle();
        assert.equal(app.game.level.index, 31);
        app.game.saved = app.game.level.total;
        app.finish();
        settle();
        assert.equal(app.screen, "results");
        assert.equal(app.levelIndex, 32);
        assert.equal(app.progress.value.level, 32);
        assert.equal(app.codes.decode(app.nextCode).level, 32);
        for (const [mode, prompt] of [
            ["Mouse", "Press left mouse button for next level"],
            ["Joystick", "Press button 1 for next level"],
            ["Keyboard", "Press Space for next level"],
        ]) {
            app.inputMode = mode;
            render();
            assert.ok(
                messages.some(({ message, y }) => message === "You rescued 100%" && y === 48),
            );
            assert.ok(
                messages.some(({ message, y }) => message.startsWith("You needed") && y === 64),
            );
            assert.ok(
                messages.some(
                    ({ message, x, y, opaque }) =>
                        message.includes("all of the new 1994") && x === 0 && y === 112 && opaque,
                ),
            );
            assert.ok(
                messages.some(({ message, y }) => message === `is ${app.nextCode}` && y === 240),
            );
            assert.ok(messages.some(({ message, y }) => message === prompt && y === 288));
        }
        app.onKey({ code: "Enter", key: "Enter", preventDefault() {} });
        settle();
        assert.equal(app.screen, "menu");
        assert.equal(app.rating, 2);
        assert.equal(app.levelIndex, 32);
        await app.preview();
        settle();
        assert.equal(app.game.level.name, "Climbing to the Top!");
        app.finish();
        settle();
        render();
        // The DOS branch checks the selected index, even after failure on Flurry 1.
        assert.ok(messages.some(({ message }) => message.includes("all of the new 1994")));
        assert.ok(messages.some(({ message }) => message === "Press Space to retry level"));
        assert.ok(!messages.some(({ message }) => message.startsWith("is ")));
        await app.next();
        settle();
        assert.equal(app.game.level.index, 32);
        app.game.saved = app.game.level.total;
        app.finish();
        settle();
        render();
        assert.ok(!messages.some(({ message }) => message.includes("all of the new 1994")));
        await app.next();
        settle();
        assert.equal(app.game.level.index, 33);
        assert.equal(app.game.level.rating, "Flurry");
        assert.equal(app.game.level.number, 2);
        assert.equal(JSON.parse(storage.get("js-lemmings.progress.holiday-1994")).level, 33);
        assert.ok(!storage.has("js-lemmings.progress.holiday-1993"));
    });
});
