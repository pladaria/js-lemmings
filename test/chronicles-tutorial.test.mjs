import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { readFgfFont } from "../src/engines/chronicles/assets/font.mjs";
import {
    ChroniclesTutorial,
    readChroniclesTutorial,
} from "../src/engines/chronicles/replay/tutorial.mjs";
import { ChroniclesResources } from "../src/engines/chronicles/assets/resources.mjs";
import { ChroniclesLevelSession } from "../src/engines/chronicles/level-session.mjs";
import { LevelEndPhase } from "../src/engines/chronicles/ending.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-tutorial.json", import.meta.url)),
);
const font = readFgfFont(
    new Uint8Array(
        await readFile(
            new URL("../assets/the-lemmings-chronicles/graphics/clasic08.fgf", import.meta.url),
        ),
    ),
);
const frame = () => ({ width: 320, height: 200, pixels: new Uint8Array(64000).fill(83) });

function originalRaster(draws) {
    const target = frame();
    const put = (x, y, color) => {
        if (x >= 0 && x < 320 && y >= 0 && y < 200) target.pixels[y * 320 + x] = color;
    };
    for (const [type, color, ...args] of draws) {
        if (type === "glyph") {
            const [x, bottom, rowBytes, height, bytes] = args;
            for (let row = 0; row < height; row++)
                for (let column = 0; column < rowBytes * 8; column++)
                    if (bytes[row * rowBytes + (column >> 3)] & (128 >> (column & 7)))
                        put(x + column, bottom - row, color);
        } else {
            const [left, right, top, bottom] = args;
            for (let y = top; y <= bottom; y++)
                for (let x = left; x <= right; x++)
                    if (type === "fill" || x === left || x === right || y === top || y === bottom)
                        put(x, y, color);
        }
    }
    return target.pixels;
}

test("all original tutorial lines retain their FGF placement, box and colors", async () => {
    for (const { level, messages } of reference.cases) {
        const bytes = await readFile(
            new URL(
                `../assets/the-lemmings-chronicles/levels/replay/level${level}.txt`,
                import.meta.url,
            ),
        );
        const lines = readChroniclesTutorial(bytes),
            tutorial = new ChroniclesTutorial(lines, font);
        assert.deepEqual(
            lines,
            messages.map(({ text }) => text),
        );
        for (const { draws } of messages) {
            assert.equal(tutorial.next(), true);
            assert.equal(tutorial.remaining, 46);
            tutorial.step();
            const target = frame();
            tutorial.render(target);
            assert.deepEqual(target.pixels, originalRaster(draws));
            assert.equal(tutorial.remaining, 45);
            const second = frame();
            tutorial.render(second);
            assert.deepEqual(second.pixels, target.pixels, "painting does not advance the message");
            assert.equal(tutorial.remaining, 45);
        }
        assert.equal(tutorial.next(), false);
        assert.equal(tutorial.remaining, 45, "exhausted TXT does not erase the last message");
        tutorial.reset();
        tutorial.step();
        assert.equal(tutorial.visible, null);
        assert.equal(tutorial.next(), true);
        assert.equal(tutorial.message, messages[0].text);
    }
});

test("tutorial countdown matches all original pause and suspension combinations", () => {
    for (const [paused, suspended, expected] of reference.gates) {
        const tutorial = new ChroniclesTutorial(["Hello"], font);
        tutorial.next();
        tutorial.step({ paused, suspended });
        assert.equal(tutorial.remaining, expected);
        assert.equal(tutorial.visible, "Hello");
    }
    const tutorial = new ChroniclesTutorial(["Hello"], font);
    tutorial.next();
    for (let update = 0; update < 46; update++) {
        tutorial.step();
        assert.equal(tutorial.visible, "Hello");
    }
    assert.equal(tutorial.remaining, 0);
    tutorial.step();
    assert.equal(tutorial.visible, null);
});

test("original demonstration resources load through the edition repository", async () => {
    const resources = new ChroniclesResources(
        { assetsURL: new URL("../assets/the-lemmings-chronicles/", import.meta.url) },
        { fetch: async (url) => ({ ok: true, arrayBuffer: async () => readFile(url) }) },
    );
    for (let level = 995; level <= 999; level++) {
        const { events, messages } = await resources.loadDemonstration(level);
        assert.equal(events.filter(({ type }) => type === "tutorial-text").length, messages.length);
        assert.equal(
            await resources.loadDemonstration(level),
            await resources.loadDemonstration(level),
            "decoded resources share one cache entry",
        );
    }
    assert.deepEqual(await resources.loadTextFont(), font);
    assert.throws(() => resources.loadDemonstration(994), /Unknown/);
    resources.destroy();
    await assert.rejects(resources.loadDemonstration(995), { name: "AbortError" });
});

test("tutorial text readers reject incomplete CRLF records", () => {
    const bytes = (text) => new TextEncoder().encode(text);
    assert.deepEqual(readChroniclesTutorial(bytes("")), []);
    assert.deepEqual(readChroniclesTutorial(bytes("\r\nHello\r\n")), ["", "Hello"]);
    assert.throws(() => readChroniclesTutorial(bytes("Hello\n")), /Invalid/);
    assert.throws(() => readChroniclesTutorial(bytes("Hello")), /Invalid/);
});

test("level sessions compose tutorial messages without advancing them during repaint", async () => {
    const resources = new ChroniclesResources(
        { assetsURL: new URL("../assets/the-lemmings-chronicles/", import.meta.url) },
        { fetch: async (url) => ({ ok: true, arrayBuffer: async () => readFile(url) }) },
    );
    const level = await resources.loadLevel(995),
        common = await resources.loadCommon(),
        demonstration = await resources.loadDemonstration(995),
        tutorial = new ChroniclesTutorial(demonstration.messages, await resources.loadTextFont());
    const session = new ChroniclesLevelSession(
        level,
        common,
        await resources.loadSpriteBanks(level),
        { tutorial, endingEnabled: false },
    );
    tutorial.next();
    session.world.paused = true;
    session.step();
    const paused = session.render().pixels.slice();
    assert.equal(tutorial.remaining, 46);
    assert.deepEqual(session.render().pixels, paused);
    assert.equal(tutorial.remaining, 46);
    const without = session.graphics.render(session.world, session.viewport, session.input);
    assert.notDeepEqual(without.pixels, paused, "the composed frame contains the tutorial box");
    session.world.paused = false;
    session.step();
    assert.equal(tutorial.remaining, 45);
    session.world.ending.phase = LevelEndPhase.COMPLETE;
    const ticks = session.world.ticks;
    assert.deepEqual(session.step(), []);
    assert.equal(session.world.ticks, ticks);
    assert.equal(tutorial.remaining, 45, "a completed session no longer updates presentation");
    resources.destroy();
});
