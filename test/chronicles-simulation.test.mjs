import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { ChroniclesResources } from "../src/engines/chronicles/assets/resources.mjs";
import { ChroniclesSimulation } from "../src/engines/chronicles/simulation.mjs";
import { ChroniclesToolStack, ToolKind } from "../src/engines/chronicles/tools.mjs";
import { CreatureKind } from "../src/engines/chronicles/creature-states.mjs";
import { markActorForRemoval } from "../src/engines/chronicles/damage.mjs";

import { ChroniclesLevelSession } from "../src/engines/chronicles/level-session.mjs";

const base = new URL("../assets/the-lemmings-chronicles/", import.meta.url);
const resources = () =>
    new ChroniclesResources(
        { assetsURL: base },
        {
            fetch: async (url) => ({ ok: true, arrayBuffer: async () => readFile(url) }),
        },
    );

test("all 97 levels simulate and render their first 180 native updates", async () => {
    const data = resources();
    try {
        const common = await data.loadCommon();
        let levels = 0;
        for (const name of await readdir(new URL("levels/", base))) {
            if (!/^level\d{3}\.dat$/.test(name)) continue;
            const level = await data.loadLevel(Number(name.slice(5, 8)));
            const session = new ChroniclesLevelSession(
                level,
                common,
                await data.loadSpriteBanks(level),
            );
            const { world } = session;
            for (let tick = 0; tick < 180; tick++) {
                session.step();
                const frame = session.render();
                assert.deepEqual(
                    [frame.width, frame.height, frame.pixels.length],
                    [320, 200, 64000],
                );
                assert.equal(
                    world.population.active,
                    world.lemmings.length,
                    `level ${level.id}, tick ${tick}: live population`,
                );
                assert.ok(world.lemmings.length <= world.capacity);
                assert.ok(world.creatures.length <= level.enemyCount);
            }
            levels++;
        }
        assert.equal(levels, 97);
        // Integration smoke coverage only; this does not assert original full-level behavior.
    } finally {
        data.destroy();
    }
});

test("world initialization distinguishes placed extras from entrance releases", async () => {
    const data = resources();
    try {
        const common = await data.loadCommon();
        const first = new ChroniclesSimulation(await data.loadLevel(1), common);
        assert.equal(first.capacity, 10);
        for (let tick = 0; tick < 46; tick++) first.step();
        assert.equal(first.lemmings.length, 0);
        first.step();
        assert.equal(first.lemmings.length, 1);
        assert.equal(first.population.unreleased, 19);
        const second = new ChroniclesSimulation(await data.loadLevel(2), common);
        assert.equal(second.capacity, 12);
        assert.equal(second.population.active, 2);
        assert.equal(second.population.unreleased, 20);
        assert.deepEqual(
            second.lemmings.map((actor) => actor.direction),
            [-1, 1],
        );
    } finally {
        data.destroy();
    }
});

test("actor cleanup resolves its reserved tool and clears enemy target ownership", async () => {
    const data = resources();
    try {
        const common = await data.loadCommon();
        const level = { ...(await data.loadLevel(2)), enemyCount: 1 };
        const world = new ChroniclesSimulation(level, common);
        const actor = world.lemmings[0];
        const tool = new ChroniclesToolStack(ToolKind.CLOCK);
        world.inventory.place(tool, 104, 58);
        tool.reservedBy = actor;
        actor.pendingPickup = tool;
        const enemy = world.spawnCreature({
            x: 100,
            y: 50,
            direction: 1,
            creatureKind: CreatureKind.HYPNOTIST,
        });
        enemy.target = actor;
        markActorForRemoval(actor, world.regionUpdates);
        world.step();
        assert.equal(actor.removed, true);
        assert.equal(tool.removed, true);
        assert.equal(tool.reservedBy, null);
        assert.equal(actor.carriedTool, null);
        assert.equal(enemy.target, null);
        assert.equal(world.population.active, 1);
    } finally {
        data.destroy();
    }
});

test("world audio keeps the last cue and nuke activation survives the next update", async () => {
    const data = resources();
    try {
        const world = new ChroniclesSimulation(await data.loadLevel(1), await data.loadCommon());
        world.playEffect(6);
        world.playEffect(0);
        assert.deepEqual(world.step({ paused: true }), [{ type: "sound", id: 0 }]);
        assert.deepEqual(world.step({ paused: true }), []);
        assert.equal(world.startNuke(), true);
        assert.deepEqual(world.step({ paused: true }), [
            { type: "sound", id: 5 },
            { type: "stop-music" },
        ]);
        assert.equal(world.nukeCountdown, 2);
        assert.deepEqual(world.step(), []);
        assert.equal(world.nukeCountdown, 1);
    } finally {
        data.destroy();
    }
});

test("logical panel input runs after the old clock state and before actor movement", async () => {
    const data = resources();
    try {
        const level = await data.loadLevel(2);
        const session = new ChroniclesLevelSession(
            level,
            await data.loadCommon(),
            await data.loadSpriteBanks(level),
        );
        const { world, input } = session;
        input.move({ x: 260, y: 170 });
        input.press(0);
        input.release(0);
        assert.deepEqual(session.step(), []);
        assert.equal(world.paused, true);
        assert.equal(world.clock.updatesRemaining, 19);
        assert.equal(world.lemmings[0].motion.remaining, 0);
        input.press(0);
        input.release(0);
        assert.deepEqual(session.step(), [{ type: "sound", id: 2 }]);
        assert.equal(world.paused, false);
        assert.equal(world.clock.updatesRemaining, 19);
        assert.notEqual(world.lemmings[0].motion.remaining, 0);
        const frame = session.render();
        const snapshot = frame.pixels.slice();
        assert.deepEqual(session.render().pixels, snapshot, "drawing does not advance animation");
    } finally {
        data.destroy();
    }
});

test("releasing the right button disables previously selected fast forward", async () => {
    const data = resources();
    try {
        const level = await data.loadLevel(1);
        const session = new ChroniclesLevelSession(
            level,
            await data.loadCommon(),
            await data.loadSpriteBanks(level),
        );
        const { input } = session;
        input.move({ x: 230, y: 180 });
        input.press(0);
        input.release(0);
        session.step();
        assert.equal(input.fastForward, true);
        input.press(2);
        session.step();
        assert.equal(input.fastForward, true);
        input.release(2);
        session.step();
        assert.equal(input.fastForward, false);
    } finally {
        data.destroy();
    }
});

test("keyboard actions cycle, resume pause and separate frontend requests", async () => {
    const data = resources();
    try {
        const level = await data.loadLevel(1);
        const session = new ChroniclesLevelSession(
            level,
            await data.loadCommon(),
            await data.loadSpriteBanks(level),
        );
        const key = (code) => {
            let prevented = false;
            session.input.key({
                code,
                preventDefault: () => {
                    prevented = true;
                },
            });
            assert.equal(prevented, true);
            session.step();
        };
        key("F5");
        assert.equal(session.graphics.toolbar.animation.selected, 5);
        key("KeyX");
        assert.equal(session.graphics.toolbar.animation.selected, 1);
        key("KeyZ");
        assert.equal(session.graphics.toolbar.animation.selected, 5);
        key("KeyP");
        assert.equal(session.world.paused, true);
        key("F1");
        assert.equal(session.world.paused, false);
        key("Enter");
        assert.equal(session.input.fastForward, true);
        session.input.resetHeld();
        assert.equal(session.input.fastForward, true, "latched fast forward survives blur");
        key("Escape");
        assert.deepEqual(session.input.requests.splice(0), [{ type: "exit" }]);
    } finally {
        data.destroy();
    }
});
