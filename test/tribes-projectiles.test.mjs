import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import tables from "../src/games/lemmings-2/tables.generated.mjs";
import {
    initializeProjectileMotion,
    advanceProjectileMotion,
    projectileHeading,
    traceProjectile,
    initializeAimedProjectile,
    advanceAimedProjectile,
} from "../src/engines/tribes/physics/projectile-motion.mjs";

const cases = JSON.parse(
    await readFile(new URL("./fixtures/tribes-projectiles.json", import.meta.url)),
);

test("projectile trajectories match original fixed-point positions and phase counters", () => {
    for (const entry of cases.motion) {
        const projectile = {};
        initializeProjectileMotion(projectile, 200, 160, entry.vx, entry.vy, tables.gravityDelays);
        for (let frame = 0; frame < entry.expected.length; frame++) {
            if (frame) advanceProjectileMotion(projectile, tables.gravityDelays);
            assert.deepEqual(
                projectile,
                entry.expected[frame],
                `${entry.vx},${entry.vy}: ${frame}`,
            );
        }
    }
});

test("projectile headings retain original asymmetric speed quantization", () => {
    for (const { vx, vy, expected } of cases.headings)
        assert.equal(
            projectileHeading(vx, vy, tables.projectileHeadingGrid),
            expected,
            `${vx},${vy}`,
        );
});

test("projectile tip and diamond probes match the original raster paths", () => {
    for (const entry of cases.traces) {
        const terrain = {
            has: (x, y) =>
                entry.terrain.some(
                    ([left, top, width, height]) =>
                        x >= left && x < left + width && y >= top && y < top + height,
                ),
        };
        const actual = traceProjectile(terrain, entry.start, entry.target, entry.radius);
        const expected = { ...entry.expected };
        if (entry.radius !== null) {
            delete actual.impact;
            delete expected.impact;
        }
        assert.deepEqual(
            actual,
            expected,
            JSON.stringify(entry.target) + ` radius ${entry.radius}`,
        );
    }
});

test("aimed projectiles retain their straight section before transitioning to gravity", () => {
    for (const entry of cases.aimed) {
        const projectile = {};
        assert.equal(
            initializeAimedProjectile(projectile, { x: 200, y: 160 }, entry.target, tables),
            entry.accepted,
        );
        if (!entry.accepted) continue;
        projectile.heading = projectileHeading(
            projectile.vx,
            projectile.vy,
            tables.projectileHeadingGrid,
        );
        for (let frame = 0; frame < entry.expected.length; frame++) {
            if (frame) {
                if (projectile.phase === "aimed")
                    advanceAimedProjectile(projectile, tables.gravityDelays);
                else {
                    advanceProjectileMotion(projectile, tables.gravityDelays, 19);
                    projectile.heading = projectileHeading(
                        projectile.vx,
                        projectile.vy,
                        tables.projectileHeadingGrid,
                    );
                }
            }
            const { x, y, vx, vy, heading, path } = projectile;
            const phase = projectile.phase === "ballistic" ? 4 : path.horizontal ? 2 : 3;
            assert.deepEqual(
                { x, y, phase, vx, vy, heading },
                entry.expected[frame],
                `${JSON.stringify(entry.target)}: ${frame}`,
            );
        }
    }
});
