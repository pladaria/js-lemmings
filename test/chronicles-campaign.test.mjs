import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ChroniclesCampaign } from "../src/engines/chronicles/campaign.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-campaign.json", import.meta.url)),
);
const records = (campaign) =>
    campaign.tribes.flatMap((tribe) => [tribe.population, ...tribe.levels]);

test("campaign initialization and 1,080 result updates match the original DOS save path", () => {
    assert.deepEqual(records(new ChroniclesCampaign()), reference.initial);
    const results = [];
    for (const id of reference.ids)
        for (const previous of reference.previous)
            for (const rescued of reference.rescues)
                for (const unreleased of reference.unreleasedCounts) {
                    const tribe = Math.floor(id / 100) + 1,
                        level = id % 100;
                    const campaign = new ChroniclesCampaign();
                    campaign.tribe(tribe).levels[level - 1] = previous;
                    campaign.recordResult(tribe, level, rescued, unreleased);
                    const result = campaign.level(tribe, level);
                    results.push(result);
                    const example = reference.examples.find(
                        (example) =>
                            example.id === id &&
                            example.previous === previous &&
                            example.saved === rescued &&
                            example.unreleased === unreleased,
                    );
                    if (example) assert.equal(result, example.result);
                }
    assert.equal(results.length, reference.count);
    assert.equal(
        createHash("sha256").update(Uint8Array.from(results)).digest("hex"),
        reference.resultSha256,
    );
});

test("campaign records retain gaps, final-level setbacks and independent tribe populations", () => {
    const campaign = new ChroniclesCampaign();
    campaign.recordResult(1, 1, 18);
    campaign.recordResult(1, 3, 22);
    campaign.recordResult(2, 30, 50);
    assert.equal(campaign.completedLevels, 3);
    assert.equal(campaign.firstUnfinished(1), 2);
    assert.equal(campaign.previousPopulation(1, 2), 18);
    assert.equal(campaign.previousPopulation(2, 1), 20);
    assert.equal(campaign.tribeComplete(2), true);
    campaign.recordResult(2, 30, 40);
    assert.equal(campaign.tribeComplete(2), false);
    const restored = new ChroniclesCampaign(campaign.toJSON());
    campaign.recordResult(1, 1, 23);
    assert.equal(restored.level(1, 1), 18);
    assert.throws(() => new ChroniclesCampaign({ tribes: [] }), /Invalid/);
});
