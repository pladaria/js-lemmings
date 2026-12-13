import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesProjectiles } from "../src/engines/chronicles/projectiles.mjs";
import { ChroniclesCollisionMap } from "../src/engines/chronicles/collision.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-hadoken.json", import.meta.url)),
);

test("Hadoken motion and wall collisions match 157,500 original DOS updates", () => {
    let updates = 0;
    for (const scenario of reference.cases) {
        const map = new ChroniclesCollisionMap(reference.width, reference.height);
        for (const [x, y, width, height, fields] of scenario.rectangles)
            for (let row = y / 2; row < (y + height) / 2; row++)
                for (let col = x / 8; col < (x + width) / 8; col++)
                    map.cells[row * map.width + col] = fields;
        const pool = new ChroniclesProjectiles();
        const projectile = pool.fireHadoken(scenario.x, scenario.y, scenario.direction ? 1 : -1);
        const digest = createHash("sha256");
        for (let tick = 0; tick < scenario.ticks; tick++) {
            pool.step(map);
            const p = projectile;
            const values = [
                p.x,
                p.y,
                p.sprite,
                p.anchorX,
                p.anchorY,
                p.impact ? 5 : 3,
                0,
                p.animationRemaining,
                0,
                p.animationDirection > 0 ? 0 : 1,
                p.velocityX,
                Number(!p.removed),
                2,
                16,
            ];
            const bytes = Buffer.alloc(values.length * 2);
            values.forEach((value, i) => bytes.writeUInt16LE(value & 65535, i * 2));
            digest.update(bytes);
            const sample = scenario.samples.find((sample) => sample.tick === tick);
            if (sample)
                assert.deepEqual(values, sample.values, `${scenario.x},${scenario.y} tick ${tick}`);
            updates++;
        }
        assert.equal(digest.digest("hex"), scenario.framesSha256, JSON.stringify(scenario));
    }
    assert.equal(updates, 157500);
});

test("the original twenty-projectile capacity is released after the impact update", () => {
    const pool = new ChroniclesProjectiles();
    const map = new ChroniclesCollisionMap(320, 160);
    for (let i = 0; i < 20; i++) assert.ok(pool.fireHadoken(320, 40, 1));
    assert.equal(pool.fireHadoken(0, 40, 1), null);
    pool.step(map);
    assert.equal(pool.fireHadoken(0, 40, 1), null);
    pool.step(map);
    assert.ok(pool.fireHadoken(0, 40, 1));
});

for (const [kind, expectedUpdates] of [
    ["bombs", 14375],
    ["grenades", 114240],
]) {
    const reference = JSON.parse(
        await readFile(new URL(`fixtures/chronicles-${kind}.json`, import.meta.url)),
    );
    test(`${kind} match ${expectedUpdates} original DOS fuse, collision and crater updates`, () => {
        let updates = 0;
        for (const scenario of reference.cases) {
            const map = new ChroniclesCollisionMap(reference.width, reference.height);
            for (const [x, y, width, height, fields] of scenario.rectangles)
                for (let row = y / 2; row < (y + height) / 2; row++)
                    for (let col = x / 8; col < (x + width) / 8; col++)
                        map.cells[row * map.width + col] = fields;
            const pool = new ChroniclesProjectiles();
            const projectile =
                kind === "bombs"
                    ? pool.plantBomb(scenario.x, scenario.y)
                    : pool.throwGrenade(scenario.x, scenario.y, scenario.direction ? 1 : -1);
            const frames = createHash("sha256");
            const terrain = createHash("sha256");
            const effects = [];
            for (let tick = 0; tick < scenario.ticks; tick++) {
                pool.step(map, { sound: (id) => effects.push([tick, id]) });
                const p = projectile;
                const values = [
                    p.x,
                    p.y,
                    p.sprite,
                    p.anchorX,
                    p.anchorY,
                    p.phase === "fuse" ? (kind === "bombs" ? 0 : 4) : p.phase === "flash" ? 1 : 2,
                    p.timer,
                    p.animationRemaining,
                    p.waterDepth,
                    p.velocityY ?? 0,
                    p.velocityX ?? 0,
                    Number(!p.removed),
                    1,
                    0,
                ];
                const bytes = Buffer.alloc(values.length * 2);
                values.forEach((value, i) => bytes.writeUInt16LE(value & 65535, i * 2));
                frames.update(bytes);
                const cells = Buffer.alloc(map.cells.length * 4);
                map.cells.forEach((value, i) => cells.writeUInt32LE(value, i * 4));
                terrain.update(cells);
                const sample = scenario.samples.find((sample) => sample.tick === tick);
                if (sample)
                    assert.deepEqual(
                        values,
                        sample.values,
                        `${kind} ${scenario.x},${scenario.y} ${scenario.terrain} tick ${tick}`,
                    );
                updates++;
            }
            assert.equal(frames.digest("hex"), scenario.framesSha256, JSON.stringify(scenario));
            assert.equal(terrain.digest("hex"), scenario.terrainSha256, JSON.stringify(scenario));
            assert.deepEqual(effects, scenario.effects);
        }
        assert.equal(updates, expectedUpdates);
    });
}
