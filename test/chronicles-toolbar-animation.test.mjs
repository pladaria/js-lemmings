import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import * as toolbar from "../src/engines/chronicles/graphics/toolbar-animation.mjs";
const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-toolbar-animation.json", import.meta.url)),
);

test("toolbar clips preserve original selection, pause and fast-forward cadence", () => {
    let total = 0;
    for (const scenario of reference.cases) {
        const animation = new toolbar.ChroniclesToolbarAnimation();
        animation.select(scenario.action);
        for (const [expected, draws] of scenario.frames) {
            const images = animation.step({
                paused: scenario.paused,
                fastForward: scenario.fast,
                disabled: scenario.disabled,
                toolKind: scenario.tool,
            });
            assert.deepEqual(
                [
                    animation.pauseFrame,
                    animation.fastFrame,
                    animation.actionFrame,
                    animation.throttleRemaining,
                    animation.fastRemaining,
                    animation.pauseRemaining,
                    animation.actionRemaining,
                ],
                expected,
                `${scenario.action}/${scenario.tool}/${scenario.paused}/${scenario.fast}/${total}`,
            );
            assert.deepEqual(
                images.map(({ x, y, frame }) => [x, y, frame]),
                draws,
            );
            total++;
        }
    }
    assert.equal(total, 52800);
});
