import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fetchChroniclesAsset } from "./chronicles-local-fetch.mjs";
import { ChroniclesCampaign } from "../src/engines/chronicles/campaign.mjs";
import { ChroniclesResources } from "../src/engines/chronicles/assets/resources.mjs";
import {
    ChroniclesResultFlow,
    chroniclesResultSequence,
    ResultScene,
} from "../src/engines/chronicles/frontend/result-flow.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-result-flow.json", import.meta.url)),
);

function originalCalls(sequence, saved) {
    return sequence.flatMap((scene) => {
        if (scene.type === ResultScene.RESULT)
            return [
                ["picture", saved ? "success.pcx" : "fail.pcx"],
                ["music", scene.music],
                ["wait", scene.ticks],
            ];
        if (scene.type === ResultScene.TRIBE_COMPLETION)
            return [["picture", "end1.pcx"], ["input"]];
        return [
            ["music", scene.music],
            ["movie", `movie\\${scene.name}.fli`],
        ];
    });
}

function campaignWithOthers(levelId, others) {
    const campaign = new ChroniclesCampaign(),
        currentTribe = Math.floor(levelId / 100) + 1;
    for (const { id } of campaign.tribes)
        if (id !== currentTribe) campaign.tribe(id).levels[29] = others.shift();
    return campaign;
}

const resources = () =>
    new ChroniclesResources(
        { assetsURL: new URL("../assets/the-lemmings-chronicles/", import.meta.url) },
        { fetch: fetchChroniclesAsset },
    );

async function settle(flow) {
    for (let count = 0; flow.fade || flow.pending; count++) {
        assert.ok(count < 300, "result palette transition must terminate");
        if (flow.pending) await flow.pending;
        else flow.step();
    }
}

async function finishMovie(flow) {
    const movie = flow.scene;
    for (let frame = 0; frame < movie.frameCount; frame++) {
        await movie.pending;
        flow.step({ milliseconds: movie.frameDuration });
    }
}

async function continueFlow(flow) {
    flow.continue();
    await settle(flow);
}

test("result and ending sequences match all original presentation branches", () => {
    for (const { levelId, saved, others, cdMusic, events, palettes } of reference.cases) {
        const campaign = campaignWithOthers(levelId, [...others]);
        const sequence = chroniclesResultSequence({ levelId, saved, reason: 1 }, campaign, {
            cdMusic,
        });
        assert.deepEqual(
            originalCalls(sequence, saved),
            events,
            JSON.stringify({ levelId, saved, others, cdMusic }),
        );
        assert.deepEqual(
            sequence.flatMap((scene) =>
                scene.palette === undefined ? [] : [["in", scene.palette], ["out"]],
            ),
            palettes,
        );
        assert.equal(
            campaign.level(Math.floor(levelId / 100) + 1, levelId % 100),
            0,
            "result presentation precedes campaign updates",
        );
    }
});

test("result suppression matches practice, attract, abort and replay conditions", () => {
    for (const { shown, ...parameters } of reference.eligibility) {
        const sequence = chroniclesResultSequence(
            { ...parameters, saved: 1 },
            new ChroniclesCampaign(),
            parameters,
        );
        assert.equal(sequence.length > 0, shown, JSON.stringify(parameters));
    }
});

test("results wait 108 BIOS ticks and completion waits for fresh input", async () => {
    const assets = resources(),
        common = { font: await assets.loadPictures("font") },
        music = [],
        completed = [];
    const flow = new ChroniclesResultFlow(assets, common, {
        onMusic: (id) => music.push(id),
        onComplete: (result) => completed.push(result),
    });
    const result = { levelId: 30, saved: 49, reason: 1, previousPopulation: 20 };
    await flow.start(result, new ChroniclesCampaign());
    await settle(flow);
    assert.equal(flow.current.type, ResultScene.RESULT);
    assert.equal(flow.render().width, 320);
    const pixels = flow.render().pixels.slice();
    flow.step({ biosTicks: 107, milliseconds: 999999 });
    assert.equal(flow.current.type, ResultScene.RESULT, "movie time does not advance BIOS waiting");
    assert.deepEqual(flow.render().pixels, pixels);
    flow.step({ biosTicks: 1 });
    assert.equal(flow.continue(), undefined, "a pending transition ignores an extra click");
    await settle(flow);
    assert.equal(flow.current.type, ResultScene.TRIBE_COMPLETION);
    flow.step({ biosTicks: 1000, milliseconds: 999999 });
    assert.equal(flow.current.type, ResultScene.TRIBE_COMPLETION);
    assert.deepEqual(completed, []);
    await continueFlow(flow);
    assert.equal(flow.finished, true);
    assert.deepEqual(completed, [result]);
    assert.deepEqual(music, [109]);
    flow.continue();
    flow.step();
    assert.equal(completed.length, 1);
    flow.destroy();
    assets.destroy();
});

test("the final result plays the tribe movie before the all-islands ending", async () => {
    const assets = resources(),
        common = { font: await assets.loadPictures("font") },
        campaign = campaignWithOthers(230, [50, 50]),
        music = [];
    const flow = new ChroniclesResultFlow(assets, common, {
        onMusic: (id) => music.push(id),
        onComplete: () => campaign.recordResult(3, 30, 55),
    });
    await flow.start({ levelId: 230, saved: 55, reason: 1, previousPopulation: 50 }, campaign);
    await settle(flow);
    await continueFlow(flow);
    assert.equal(flow.current.type, ResultScene.TRIBE_COMPLETION);
    await continueFlow(flow);
    assert.equal(flow.current.name, "e-lev10");
    assert.equal(campaign.tribeComplete(3), false);
    assert.equal(flow.render().height, 200);
    const pixels = flow.render().pixels.slice();
    flow.step({ milliseconds: flow.scene.frameDuration / 2 });
    assert.deepEqual(flow.render().pixels, pixels);
    await finishMovie(flow);
    assert.equal(flow.render().height, 200, "hold the last frame during the next download");
    await settle(flow);
    assert.equal(flow.current.name, "the-end");
    await finishMovie(flow);
    await settle(flow);
    assert.equal(flow.finished, true);
    assert.equal(campaign.tribeComplete(3), true);
    assert.deepEqual(music, [109, 107, 103]);
    flow.destroy();
    assets.destroy();
});

test("skipped results return directly and stale asynchronous loads cannot reappear", async () => {
    const assets = resources(),
        common = { font: await assets.loadPictures("font") },
        done = [];
    const flow = new ChroniclesResultFlow(assets, common, {
        onComplete: ({ levelId }) => done.push(levelId),
    });
    await flow.start({ levelId: 990, saved: 1, reason: 1 }, new ChroniclesCampaign());
    await settle(flow);
    assert.equal(flow.finished, true);
    assert.equal(flow.render(), null);
    assert.deepEqual(done, [990]);
    let release;
    const delayed = new Promise((resolve) => {
        release = resolve;
    });
    const original = assets.loadPicture.bind(assets);
    assets.loadPicture = async (name) => {
        await delayed;
        return original(name);
    };
    const loading = flow.start({ levelId: 1, saved: 1, reason: 1 }, new ChroniclesCampaign());
    flow.destroy();
    release();
    await loading;
    assert.equal(flow.render(), null);
    assert.equal(flow.current, null);
    assert.deepEqual(done, [990]);
    assets.destroy();
});

test("movie interruption follows the original key and mouse policy", async () => {
    const inputs = JSON.parse(
        await readFile(new URL("fixtures/chronicles-movie-input.json", import.meta.url)),
    );
    const assets = resources(),
        common = { font: await assets.loadPictures("font") };
    for (const { key, mouse, interrupted } of inputs.cases) {
        const flow = new ChroniclesResultFlow(assets, common);
        await flow.start({ levelId: 30, saved: 50, reason: 1 }, new ChroniclesCampaign());
        await settle(flow);
        await continueFlow(flow);
        await continueFlow(flow);
        assert.equal(flow.current.type, ResultScene.MOVIE);
        if (key || mouse) await continueFlow(flow);
        assert.equal(flow.finished, interrupted, `key=${key}, mouse=${mouse}`);
        flow.destroy();
    }
    assets.destroy();
});

test("result fades block input and defer music and BIOS waiting until visible", async () => {
    const assets = resources();
    const music = [],
        completed = [];
    const flow = new ChroniclesResultFlow(
        assets,
        { font: await assets.loadPictures("font") },
        {
            onMusic: (id) => music.push(id),
            onComplete: () => completed.push(true),
        },
    );
    try {
        await flow.start({ levelId: 1, saved: 1, reason: 1 }, new ChroniclesCampaign());
        assert.ok(flow.render().palette.every((component) => component === 0));
        assert.deepEqual(music, []);
        assert.equal(flow.continue(), undefined);
        flow.step({ biosTicks: 108, milliseconds: 99999 });
        assert.equal(flow.elapsed, 0);
        await settle(flow);
        assert.deepEqual(music, [109]);
        assert.equal(flow.current.type, ResultScene.RESULT);
        flow.continue();
        assert.equal(flow.continue(), undefined);
        assert.deepEqual(completed, []);
        while (flow.fade) flow.step();
        assert.ok(flow.render().palette.every((component) => component === 0));
        await flow.pending;
        assert.deepEqual(completed, [true]);
    } finally {
        flow.destroy();
        assets.destroy();
    }
});
