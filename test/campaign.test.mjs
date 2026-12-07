import assert from "node:assert/strict";
import { test } from "node:test";

import { ClassicCampaign } from "../src/engines/classic/campaign.mjs";
import { AccessCodes } from "../src/engines/classic/engine/codes.mjs";
import { AssetRepository } from "../src/engines/classic/assets/repository.mjs";
import { loadLevel } from "../src/engines/classic/assets/levels.mjs";
import { definition, repository } from "./helpers.mjs";

test("campaigns number uneven difficulty groups and enforce their own level bounds", async () => {
    const edition = {
        ...definition,
        ratings: [
            { name: "First", levels: 2 },
            { name: "Second", levels: 3 },
        ],
    };
    const campaign = new ClassicCampaign(edition.ratings);
    assert.equal(campaign.levelCount, 5);
    assert.equal(campaign.ratings[1].first, 2);
    assert.deepEqual(campaign.levelInfo(4), { rating: "Second", number: 3 });
    const assets = new AssetRepository(edition);
    assets.read = repository.read;
    const level = await loadLevel(assets, 2);
    assert.equal(level.rating, "Second");
    assert.equal(level.number, 1);
    await assert.rejects(loadLevel(assets, 5), RangeError);
    const codes = new AccessCodes(edition.tables.codeSeed, campaign.levelCount);
    assert.deepEqual(codes.decode(codes.encode(4)), { level: 4, variant: 0 });
    assert.throws(() => codes.encode(5), RangeError);
    const originalCodes = new AccessCodes(definition.tables.codeSeed, 120);
    assert.equal(codes.decode(originalCodes.encode(5)), null);
});
