import assert from "node:assert/strict";
import test from "node:test";
import { ChroniclesCanvas } from "../src/engines/chronicles/graphics/canvas.mjs";

test("presentation preserves resolution changes and distinct DAC/PCX palettes", () => {
    const presented = [];
    let crtFrames = 0;
    const context = {
        createImageData: (width, height) => ({
            width,
            height,
            data: new Uint8ClampedArray(width * height * 4),
        }),
        putImageData: (image) => presented.push({ ...image, data: image.data.slice() }),
    };
    const canvas = { width: 0, height: 0, getContext: () => context };
    const output = new ChroniclesCanvas(canvas, { present: () => crtFrames++ });
    const palette = new Uint8Array(768);
    palette.set([0xea, 63, 128], 3);
    output.present({ width: 320, height: 200, pixels: new Uint8Array(64000).fill(1), palette });
    assert.deepEqual(Array.from(presented[0].data.subarray(0, 4)), [170, 255, 0, 255]);
    output.present({
        width: 320,
        height: 240,
        pixels: new Uint8Array(76800).fill(1),
        palette,
        paletteBits: 8,
    });
    assert.deepEqual([canvas.width, canvas.height], [320, 240]);
    assert.deepEqual(Array.from(presented[1].data.subarray(0, 4)), [234, 63, 128, 255]);
    assert.equal(crtFrames, 2);
});
