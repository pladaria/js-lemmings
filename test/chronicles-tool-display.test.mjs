import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesToolDisplay } from "../src/engines/chronicles/input/tool-display.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-tool-display.json", import.meta.url)),
);

test("hover tool display preserves original refresh, expiry and animation restart", () => {
    for (const { action, trace } of reference.cases) {
        const display = new ChroniclesToolDisplay();
        for (const [input, expected] of trace) {
            let event;
            if (input[0] === "show") {
                const [, kind, quantity, pressed] = input;
                event = display.show({ kind, quantity }, { pressed: Boolean(pressed) });
            } else {
                const [, pressed, fastForward, immediate] = input;
                event = display.clear({
                    pressed: Boolean(pressed),
                    fastForward: Boolean(fastForward),
                    immediate: Boolean(immediate),
                });
            }
            const restart = event.restart && (input[0] !== "show" || action === 4);
            assert.deepEqual(
                [
                    Number(display.pressed),
                    display.tool?.kind ?? 0,
                    display.tool?.quantity ?? 0,
                    display.remaining,
                    restart ? 0 : 7,
                    restart ? 1 : 2,
                ],
                expected,
                `${action}: ${JSON.stringify(input)}`,
            );
        }
    }
});
