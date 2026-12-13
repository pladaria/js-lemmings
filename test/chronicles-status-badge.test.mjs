import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesStatusBadge } from "../src/engines/chronicles/graphics/status-badge.mjs";
import { ChroniclesResources } from "../src/engines/chronicles/assets/resources.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-status-badge.json", import.meta.url)),
);

test("replay and learner badges match original retrace traces and playback completion", () => {
    for (const entry of reference.cases.filter(({ editor }) => !editor)) {
        const animation = { remainingRetraces: reference.initialCounter };
        const badge = new ChroniclesStatusBadge([], { animation });
        for (const [tick, expected] of entry.frames.entries()) {
            badge.retrace({ playing: entry.playing && tick < 27, learner: entry.learner });
            assert.equal(animation.remainingRetraces, expected.counter);
            assert.equal(badge.imageIndex, expected.image);
            assert.equal(badge.visible, expected.draws.length > 0);
            if (badge.visible) assert.deepEqual(expected.draws[0].slice(1, 3), [300, 2]);
        }
    }
});

test("the replay blink countdown persists across levels but the initial picture resets", () => {
    const animation = { remainingRetraces: 10 };
    const first = new ChroniclesStatusBadge([], { animation });
    for (let i = 0; i < 13; i++) first.retrace({ playing: true, learner: false });
    assert.equal(first.imageIndex, 7);
    const next = new ChroniclesStatusBadge([], { animation });
    assert.equal(next.imageIndex, 6);
    assert.equal(animation.remainingRetraces, 7);
    for (let i = 0; i < 7; i++) next.retrace({ playing: true, learner: false });
    assert.equal(next.imageIndex, 7);
    next.retrace({ playing: false, learner: true });
    assert.equal(next.imageIndex, 8);
    assert.equal(animation.remainingRetraces, 10);
});

test("the fixed status badge uses the original transparent POINTER.RAW artwork", async () => {
    const resources = new ChroniclesResources(
        { assetsURL: new URL("../assets/the-lemmings-chronicles/", import.meta.url) },
        { fetch: async (url) => ({ ok: true, arrayBuffer: () => readFile(url) }) },
    );
    try {
        const common = await resources.loadCommon();
        const target = { width: 320, height: 200, pixels: new Uint8Array(64000).fill(59) };
        const badge = new ChroniclesStatusBadge(common.pointers);
        for (let i = 0; i < 3; i++) badge.retrace({ playing: false, learner: true });
        badge.render(target);
        const image = common.pointers[8];
        for (let y = 0; y < 16; y++) {
            for (let x = 0; x < 16; x++) {
                assert.equal(
                    target.pixels[(y + 2) * 320 + x + 300],
                    image.pixels[y * 16 + x] || 59,
                );
            }
        }
        assert.equal(target.pixels[2 * 320 + 299], 59);
    } finally {
        resources.destroy();
    }
});
