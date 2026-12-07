import assert from "node:assert/strict";
import { test } from "node:test";

import { MenuScroller } from "../src/engines/classic/graphics/menu-scroller.mjs";
import { Renderer } from "../src/engines/classic/graphics/renderer.mjs";
import { Surface } from "../src/graphics/surface.mjs";

import { definition, main } from "./helpers.mjs";

function renderer() {
    const view = new Renderer(
        { width: 640, height: 350, getContext: () => ({}) },
        main,
        definition,
    );
    view.present = () => {};
    return view;
}
function pixel(image, x, y) {
    const offset = (y * image.width + x) * 4;
    return Array.from(image.rgba.subarray(offset, offset + 4));
}
function originalPixel(offset, width, height, x, y) {
    const data = main[4].data;
    const planeSize = (width * height) / 8;
    const byte = y * (width / 8) + (x >>> 3);
    const bit = 128 >>> (x & 7);
    let color = 0;
    for (let plane = 0; plane < 4; plane++) {
        if (data[offset + plane * planeSize + byte] & bit) color |= 1 << plane;
    }
    return color;
}

test("the ribbon and both crank operators use the original VGA bitmaps and positions", () => {
    const view = renderer();
    const scroller = view.menuScroller;
    for (let tick = 0; tick < 16; tick++) {
        const surface = new Surface(640, 350);
        scroller.draw(surface);
        const frame = (tick + 1) % 16;
        for (const [offset, left] of [
            [0x2a00, 0],
            [0x4200, 592],
        ]) {
            for (let y = 0; y < 16; y++) {
                for (let x = 0; x < 48; x++) {
                    const color = originalPixel(offset + frame * 384, 48, 16, x, y);
                    assert.deepEqual(pixel(surface, left + x, 334 + y), [
                        ...view.menuPalette[color],
                        255,
                    ]);
                }
            }
        }
        // The leading spaces expose the tape texture moving four pixels per update.
        for (let y = 0; y < 16; y++) {
            for (let x = 0; x < 544; x++) {
                const color = originalPixel(0x5a00, 16, 16, (x + tick * 4) % 16, y);
                assert.deepEqual(pixel(surface, 48 + x, 334 + y), [
                    ...view.menuPalette[color],
                    255,
                ]);
            }
        }
        scroller.tick();
    }
});

test("credit pauses stop both the letters and cranks for 100 updates before resuming", () => {
    const view = renderer();
    const scroller = view.menuScroller;
    let ticks = 0;
    while (scroller.pauseTicks === 0 && ticks < 300) {
        scroller.tick();
        ticks++;
    }
    assert.equal(ticks, 151);
    assert.equal(scroller.pauseTicks, 100);
    const surface = new Surface(640, 350);
    scroller.draw(surface);
    // At the first pause, Lemmings By DMA Design is held on the ribbon.
    const glyph = 0x69b0 + ("L".charCodeAt(0) - 33) * 96;
    const data = main[4].data;
    let visible = 0;
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const byte = y * 2 + (x >>> 3);
            const bit = 128 >>> (x & 7);
            if (!(data[glyph + 64 + byte] & bit)) continue;
            const color =
                4 | (data[glyph + byte] & bit ? 1 : 0) | (data[glyph + 32 + byte] & bit ? 2 : 0);
            assert.deepEqual(pixel(surface, 140 + x, 334 + y), [...view.menuPalette[color], 255]);
            visible++;
        }
    }
    assert.ok(visible > 0);
    const before = surface.rgba.slice();
    for (let i = 0; i < 100; i++) scroller.tick();
    scroller.draw(surface);
    assert.deepEqual(surface.rgba, before);
    assert.equal(scroller.pauseTicks, 0);
    scroller.tick();
    scroller.draw(surface);
    assert.notDeepEqual(surface.rgba, before);
});

test("ribbon timing is independent of browser frame rate and resets when the menu returns", () => {
    const view = renderer();
    const whole = view.menuScroller;
    const chunks = new MenuScroller(view.menuData, view.menuPalette, definition);
    whole.advance(0);
    chunks.advance(0);
    whole.advance(1000);
    // Thirty updates move the tape 120 pixels and advance the same crank sequence.
    assert.equal(whole.scrollPixels, 124);
    assert.equal(whole.characterIndex, 7);
    whole.advance(8000);
    for (let time = 10; time <= 8000; time += 10) chunks.advance(time);
    assert.deepEqual(chunks.buffer, whole.buffer);
    assert.equal(chunks.scrollPixels, whole.scrollPixels);
    assert.equal(chunks.pauseTicks, whole.pauseTicks);
    assert.equal(chunks.messageIndex, whole.messageIndex);
    const before = whole.buffer.rgba.slice();
    whole.resetClock();
    whole.advance(100000);
    assert.deepEqual(whole.buffer.rgba, before);
    whole.reset();
    assert.equal(whole.scrollPixels, 4);
    assert.equal(whole.messageIndex, 0);
    assert.equal(whole.characterIndex, 0);
    const initial = new MenuScroller(view.menuData, view.menuPalette, definition);
    assert.deepEqual(whole.buffer, initial.buffer);
});

test("the credit stream loops and palette fades hold the ribbon still", () => {
    const view = renderer();
    const scroller = view.menuScroller;
    let seenLastMessage = false;
    let wrapped = false;
    for (let i = 0; i < 2000; i++) {
        scroller.tick();
        if (scroller.messageIndex === 6) seenLastMessage = true;
        if (seenLastMessage && scroller.messageIndex === 0) {
            wrapped = true;
            break;
        }
    }
    assert.ok(wrapped);
    assert.equal(scroller.characterIndex, 1);
    scroller.reset();
    view.fade = { active: true };
    view.menu({ rating: 0, audio: { mode: 3 } }, 0);
    const before = scroller.buffer.rgba.slice();
    view.menu({ rating: 0, audio: { mode: 3 } }, 1000);
    assert.deepEqual(scroller.buffer.rgba, before);
    view.fade.active = false;
    view.menu({ rating: 0, audio: { mode: 3 } }, 1500);
    view.menu({ rating: 0, audio: { mode: 3 } }, 1600);
    assert.notDeepEqual(scroller.buffer.rgba, before);
});
