import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createHash } from "node:crypto";
import { ChroniclesResources } from "../src/engines/chronicles/assets/resources.mjs";
import { ChroniclesSimulation } from "../src/engines/chronicles/simulation.mjs";
import { ChroniclesLemming } from "../src/engines/chronicles/lemming.mjs";
import { CreatureKind } from "../src/engines/chronicles/creature-states.mjs";
import { LemmingState } from "../src/engines/chronicles/lemming-states.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-coupled-world.json", import.meta.url)),
);
const kinds = [null, ...Object.values(CreatureKind)];
const states = new Map([
    [LemmingState.FALLING, 1],
    [LemmingState.WALKING, 2],
    [LemmingState.DYING, 4],
    [LemmingState.IN_WATER, 24],
    [LemmingState.GRABBED, 22],
    [LemmingState.HYPNOTIZED, 23],
    [LemmingState.HYPNOSIS_DEATH, 25],
]);
function actorSnapshot(actor) {
    if (!actor || actor.removed) return null;
    const m = actor.motion;
    return [
        m.x,
        m.y,
        m.pendingX,
        m.pendingY,
        m.originX,
        m.originY,
        0,
        m.height,
        Number(actor.direction > 0) |
            (m.phase ? 2 : 0) |
            (actor.fall.active ? 8 : 0) |
            (actor.abilities.clinging ? 16 : 0) |
            (actor.abilities.umbrella || actor.water.onSurface ? 32 : 0),
        actor.lastStepDepth,
        actor.fall.probeDepth,
        actor.fall.counter,
        m.pose,
        m.category,
        states.get(actor.state),
        actor.nextPose,
        0,
        m.remaining,
        actor.frame?.sprite,
        actor.hypnosisTimer,
    ];
}
function creatureSnapshot(actor) {
    if (!actor || actor.removed) return null;
    const m = actor.motion;
    return [
        m.x,
        m.y,
        m.pendingX,
        m.pendingY,
        m.originX,
        m.originY,
        m.width,
        m.height,
        Number(actor.direction > 0),
        actor.pose,
        actor.spawnY,
        actor.kind === CreatureKind.BURROWER ? actor.burrowRemaining : actor.targetY,
        actor.targetDirection,
        m.remaining,
        m.spriteBank,
        actor.frame.sprite,
        actor.target?.id ?? 0,
        actor.victim?.id ?? 0,
    ];
}

test("moving lemmings and enemies match original motion and reactions", async () => {
    const data = new ChroniclesResources(
        { assetsURL: new URL("../assets/the-lemmings-chronicles/", import.meta.url) },
        { fetch: async (url) => ({ ok: true, arrayBuffer: async () => readFile(url) }) },
    );
    try {
        const common = await data.loadCommon();
        const base = await data.loadLevel(1);
        for (const [index, scenario] of reference.cases.entries()) {
            const label = `scene ${index}: ${scenario.kind}/${scenario.facing}/${scenario.terrain}`;
            const level = {
                ...base,
                width: 640,
                height: 320,
                permanent: [],
                destructible: [],
                enemyCount: 1,
                lemmingStyle: scenario.style,
            };
            const world = new ChroniclesSimulation(level, common, { endingEnabled: false });
            for (const [x, y, width, height, fields] of scenario.rectangles)
                for (let row = y / 2; row < (y + height) / 2; row++)
                    for (let column = x / 8; column < (x + width) / 8; column++)
                        world.collisions.cells[row * world.collisions.width + column] = fields;
            world.lemmings = scenario.actors.map(
                ([x, y, facing], i) =>
                    new ChroniclesLemming(i + 1, x, y, {
                        direction: facing ? 1 : -1,
                    }),
            );
            for (const actor of world.lemmings) world.population.release({ placed: true });
            const creature = world.spawnCreature({
                x: 160,
                y: 74,
                direction: scenario.facing ? 1 : -1,
                creatureKind: kinds[scenario.kind],
            });
            const sounds = [];
            const queue = world.playEffect.bind(world);
            let tick = 0;
            world.playEffect = (id) => {
                sounds.push([tick, id]);
                queue(id);
            };
            const samples = new Map(scenario.samples);
            const frames = [];
            const terrain = createHash("sha256");
            const cells = Buffer.alloc(world.collisions.cells.length * 4);
            for (; tick < scenario.frameCount; tick++) {
                world.step();
                const actual = [
                    scenario.actors.map((_, i) =>
                        actorSnapshot(world.lemmings.find((actor) => actor.id === i + 1)),
                    ),
                    creatureSnapshot(creature),
                    world.motionEffects.active.map((effect) => [
                        effect.id,
                        effect.x,
                        effect.y,
                        effect.width,
                        effect.height,
                        Number(effect.behindActors),
                        effect.direction,
                        effect.remaining,
                        effect.spriteBank,
                        effect.frame.sprite,
                    ]),
                ];
                if (samples.has(tick))
                    assert.deepEqual(actual, samples.get(tick), `${label}, tick ${tick}`);
                frames.push(actual);
                for (let cell = 0; cell < world.collisions.cells.length; cell++)
                    cells.writeUInt32LE(world.collisions.cells[cell], cell * 4);
                terrain.update(cells);
            }
            assert.equal(
                createHash("sha256").update(JSON.stringify(frames)).digest("hex"),
                scenario.framesSha256,
                label,
            );
            assert.equal(terrain.digest("hex"), scenario.terrainSha256);
            assert.deepEqual(sounds, scenario.sounds);
        }
    } finally {
        data.destroy();
    }
});

test("world stages preserve original pause changes across the input boundary", async () => {
    const order = JSON.parse(
        await readFile(new URL("fixtures/chronicles-world-order.json", import.meta.url)),
    );
    const data = new ChroniclesResources(
        { assetsURL: new URL("../assets/the-lemmings-chronicles/", import.meta.url) },
        { fetch: async (url) => ({ ok: true, arrayBuffer: async () => readFile(url) }) },
    );
    try {
        const common = await data.loadCommon();
        const base = await data.loadLevel(1);
        for (const scenario of order.cases) {
            const world = new ChroniclesSimulation(
                { ...base, permanent: [], destructible: [] },
                common,
                { endingEnabled: false },
            );
            const stages = [];
            world.paused = scenario.paused;
            world.suspended = scenario.suspended;
            world.nukeCountdown = Number(scenario.nuke);
            world.clock.step = ({ paused }) => {
                if (!paused) stages.push("clock");
                return { sound: null };
            };
            world.release.step = (_, { stopped }) => {
                if (!stopped) stages.push("release");
            };
            // Avoid the nuke release gate: this oracle isolates call order, not countdown values.
            if (scenario.nuke) world.nukeCountdown = 2;
            world.stepNuke = () => stages.push("nuke");
            world.regionUpdates.step = () => stages.push("regions");
            world.lemmings = [{ update: () => stages.push("actors") }];
            world.creatures = [{ update: () => stages.push("creatures") }];
            world.motionEffects.step = () => stages.push("effects");
            world.projectiles.step = () => stages.push("projectiles");
            world.scene.advanceObjects = () => {
                stages.push("objects");
                return [];
            };
            world.inventory.stepGround = () => stages.push("ground");
            world.step({
                input: () => {
                    stages.push("input");
                    world.paused = scenario.newPaused;
                    world.suspended = scenario.newSuspended;
                },
            });
            assert.deepEqual(stages, scenario.stages, JSON.stringify(scenario));
        }
    } finally {
        data.destroy();
    }
});
