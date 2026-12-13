import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
    readFrontendOutline,
    drawFrontendOutline,
    TITLE_OUTLINES,
    titleOutlineColor,
    ChroniclesHoverOutline,
    mapOutlineName,
} from "../src/engines/chronicles/graphics/frontend-outline.mjs";
import layout from "../src/games/the-lemmings-chronicles/frontend-data.mjs";
import { pointInRegion } from "../src/engines/chronicles/frontend/hit-regions.mjs";
import { ChroniclesMapScreen } from "../src/engines/chronicles/frontend/maps.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-frontend-outlines.json", import.meta.url)),
);

test("title, VGA and SVGA outlines retain the original points and colors", async () => {
    for (const entry of reference.cases) {
        const large = entry.screen === "smap";
        const source =
            entry.screen === "title"
                ? TITLE_OUTLINES[entry.action]
                : mapOutlineName({ classic: 1, egyptian: 3, shadow: 2 }[entry.action], large);
        assert.equal(source, entry.source);
        const bytes = await readFile(
            new URL(`../assets/the-lemmings-chronicles/front/${source}.dat`, import.meta.url),
        );
        const points = readFrontendOutline(bytes);
        const map = new ChroniclesMapScreen(null, null, null);
        for (const expected of entry.frames) {
            map.step();
            const frame = { width: large ? 640 : 320, height: large ? 480 : 240 };
            frame.pixels = Uint8Array.from(
                { length: frame.width * frame.height },
                (_, index) =>
                    ((index % frame.width) * 3 + Math.floor(index / frame.width) * 5) % 256,
            );
            const color =
                entry.screen === "title" ? titleOutlineColor(entry.action) : map.animation.color;
            drawFrontendOutline(frame, points, color);
            assert.equal(points.length / 2, expected.count);
            assert.equal(color, expected.color);
            assert.equal(createHash("sha256").update(frame.pixels).digest("hex"), expected.digest);
        }
    }
});

test("outline readers reject partial records and drawing clips to the picture bounds", () => {
    assert.throws(() => readFrontendOutline(new Uint8Array(7)), /Invalid/);
    const target = { width: 2, height: 2, pixels: new Uint8Array(4) };
    drawFrontendOutline(target, Int16Array.of(-1, 0, 0, -1, 0, 0, 2, 1, 1, 2), 232);
    assert.deepEqual([...target.pixels], [232, 0, 0, 0]);
});

test("hover flashing matches original title, VGA and SVGA input/render cadence", async () => {
    const cadence = JSON.parse(
        await readFile(new URL("fixtures/chronicles-outline-cadence.json", import.meta.url)),
    );
    for (const entry of cadence.cases) {
        const title = entry.screen === "title",
            large = entry.screen === "smap";
        const controls = title
            ? layout.titleControls
            : large
              ? layout.svgaMapControls
              : layout.mapControls;
        const outline = new ChroniclesHoverOutline({
            animation: title ? null : { color: 49 },
        });
        const pictures = new Map();
        for (const expected of entry.frames) {
            const [x, y] = expected.point;
            const hover = controls.find(({ polygon }) => pointInRegion({ x, y }, polygon));
            const target = !hover
                ? null
                : title
                  ? hover.action
                  : mapOutlineName(hover.tribe, large);
            outline.step(target);
            const frame = { width: large ? 640 : 320, height: large ? 480 : 240 };
            frame.pixels = Uint8Array.from(
                { length: frame.width * frame.height },
                (_, index) =>
                    ((index % frame.width) * 3 + Math.floor(index / frame.width) * 5) % 256,
            );
            if (outline.visible) {
                const name = title
                    ? TITLE_OUTLINES[outline.visible.target]
                    : outline.visible.target;
                if (!pictures.has(name))
                    pictures.set(
                        name,
                        readFrontendOutline(
                            await readFile(
                                new URL(
                                    `../assets/the-lemmings-chronicles/front/${name}.dat`,
                                    import.meta.url,
                                ),
                            ),
                        ),
                    );
                drawFrontendOutline(frame, pictures.get(name), outline.visible.color);
            }
            assert.equal(
                createHash("sha256").update(frame.pixels).digest("hex"),
                expected.digest,
                JSON.stringify({
                    screen: entry.screen,
                    point: expected.point,
                    page: expected.page,
                }),
            );
        }
    }
});
