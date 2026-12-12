import { JsonStore } from "../platform/storage.mjs";

/** Read existing saves without loading game code/assets or migrating/writing browser storage. */
export function readGameProgress(game, storage) {
    const total = game.levelCount;
    if (!game.supported || !Number.isInteger(total) || total <= 0) return null;
    const saved = new JsonStore(game.progress?.key ?? `js-lemmings.progress.${game.id}`, {
        storage,
        legacyKey: game.progress?.legacyKey,
    }).read();
    let completed = 0;
    if (saved?.version === 1) {
        if (game.engine === "classic") completed = countClassic(saved, total);
        else if (game.engine === "tribes") completed = countTribes(saved, total);
        else if (game.engine === "chronicles") completed = countChronicles(saved);
    }
    return { completed, total };
}

function countClassic(saved, total) {
    if (
        !Number.isInteger(saved.level) ||
        saved.level < 0 ||
        saved.level >= total ||
        !saved.best ||
        typeof saved.best !== "object" ||
        Array.isArray(saved.best)
    )
        return 0;
    // Only successful results enter best. Access codes and level selection do not complete levels.
    const levels = new Set();
    for (const [level, percent] of Object.entries(saved.best))
        if (
            /^\d+$/.test(level) &&
            Number(level) < total &&
            Number.isInteger(percent) &&
            percent >= 0 &&
            percent <= 100
        )
            levels.add(Number(level));
    return levels.size;
}

function countTribes(saved, total) {
    const campaign = saved.campaign;
    if (
        !campaign ||
        !Number.isInteger(campaign.tribe) ||
        campaign.tribe < 0 ||
        campaign.tribe >= 12 ||
        !Number.isInteger(campaign.level) ||
        campaign.level < 0 ||
        campaign.level >= 10 ||
        !Array.isArray(campaign.records) ||
        campaign.records.length !== total ||
        !campaign.records.every(
            (record) =>
                record &&
                Number.isInteger(record.saved) &&
                record.saved >= 0 &&
                record.saved <= 60 &&
                Number.isInteger(record.medal) &&
                record.medal >= 0 &&
                record.medal <= 3,
        )
    )
        return 0;
    // Match TribesProgress.completion: any recorded survivors or medal completes that level.
    return campaign.records.filter((record) => record.saved !== 0 || record.medal !== 0).length;
}

function countChronicles(saved) {
    const tribes = saved.campaign?.tribes;
    const validCount = (value) => Number.isInteger(value) && value >= 0 && value <= 255;
    if (
        !Array.isArray(tribes) ||
        tribes.length !== 3 ||
        !tribes.every(
            (tribe, index) =>
                tribe?.id === index + 1 &&
                validCount(tribe.population) &&
                Array.isArray(tribe.levels) &&
                tribe.levels.length === 30 &&
                Array.from(tribe.levels).every(validCount),
        )
    )
        return 0;
    // Named slots are snapshots. The library displays the currently loaded campaign only.
    return tribes.reduce(
        (total, tribe) => total + tribe.levels.filter((count) => count > 0).length,
        0,
    );
}
