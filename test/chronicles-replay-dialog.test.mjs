import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesResources } from "../src/engines/chronicles/assets/resources.mjs";
import {
    ChroniclesFrontendArt,
    pictureFrame,
} from "../src/engines/chronicles/graphics/frontend.mjs";
import { ChroniclesFrontendText } from "../src/engines/chronicles/graphics/frontend-text.mjs";
import {
    ChroniclesReplayDialog,
    ReplayDialog,
} from "../src/engines/chronicles/frontend/replay-dialog.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-replay-dialog.json", import.meta.url)),
);

function originalRaster(background, draws, art) {
    const frame = pictureFrame(background),
        put = (x, y, color) => {
            if (x >= 0 && x < frame.width && y >= 0 && y < frame.height)
                frame.pixels[y * frame.width + x] = color;
        };
    for (const [type, color, ...args] of draws) {
        if (type === "picture") art.draw(frame, [color, ...args]);
        else if (type === "glyph") {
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
    return frame.pixels;
}

test("replay dialogs retain original pressed sprites, boxes, text and Y/N policy", async () => {
    const resources = new ChroniclesResources(
        { assetsURL: new URL("../assets/the-lemmings-chronicles/", import.meta.url) },
        { fetch: async (url) => ({ ok: true, arrayBuffer: () => readFile(url) }) },
    );
    const banks = await resources.loadFrontend(),
        art = new ChroniclesFrontendArt(banks),
        text = new ChroniclesFrontendText(banks.textFont);
    for (const { tribe, kind, answer, accepted, draws } of reference.cases) {
        const background = await resources.loadPicture(["progc", "progs", "proge"][tribe - 1]);
        const values = [],
            dialog = new ChroniclesReplayDialog(
                kind ? ReplayDialog.OVERWRITE : ReplayDialog.UNAVAILABLE,
                tribe,
                art,
                text,
                (value) => values.push(value),
            );
        assert.deepEqual(
            dialog.render(pictureFrame(background)).pixels,
            originalRaster(background, draws, art),
        );
        dialog.key({ key: "Shift", code: "ShiftLeft" });
        assert.equal(dialog.closed, false);
        dialog.key({ key: "x", code: "KeyX" });
        if (kind) {
            assert.equal(dialog.closed, false);
            dialog.key({ key: "Escape", code: "Escape" });
            assert.equal(dialog.closed, false);
            dialog.key({ key: answer.toUpperCase(), code: `Key${answer.toUpperCase()}` });
        }
        assert.deepEqual(values, [accepted]);
        dialog.key({ key: "y", code: "KeyY" });
        assert.equal(values.length, 1);
    }
    resources.destroy();
});
