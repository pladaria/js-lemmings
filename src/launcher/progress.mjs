import { JsonStore } from "../platform/storage.mjs";

export function progressKey(game) {
    return game.progress?.key ?? `js-lemmings.progress.${game.id}`;
}

/** Read existing saves without loading game code/assets or migrating/writing browser storage. */
export function readGameProgress(game, storage) {
    const total = game.levelCount;
    if (!game.supported || !Number.isInteger(total) || total <= 0) return null;
    const saved = new JsonStore(progressKey(game), {
        storage,
        legacyKey: game.progress?.legacyKey,
    }).read();
    return { completed: countCompleted(game, saved) ?? 0, total };
}

// Keep invalid data distinct from a valid campaign with no completed levels.
function countCompleted(game, saved) {
    if (saved?.version !== 1) return null;
    if (game.engine === "revolution") {
        if (!saved.best || typeof saved.best !== "object" || Array.isArray(saved.best)) return null;
        const entries = Object.entries(saved.best);
        if (
            !entries.every(
                ([index, rescued]) =>
                    /^(0|[1-9]\d*)$/.test(index) &&
                    Number(index) < game.levelCount &&
                    Number.isInteger(rescued) &&
                    rescued > 0,
            )
        )
            return null;
        return entries.length;
    }
    if (game.engine === "classic") return countClassic(saved, game.levelCount);
    if (game.engine === "tribes") return countTribes(saved.campaign, game.levelCount);
    if (game.engine === "chronicles") return countChronicles(saved.campaign);
    return null;
}

/** Import checks every snapshot, even though the selector only counts the current campaign. */
export function validGameSave(game, saved) {
    const completed = countCompleted(game, saved);
    if (completed === null) return false;
    if (game.engine === "revolution") return true;
    if (game.engine === "classic") return completed === Object.keys(saved.best).length;
    const { slots, activeSlot } = saved;
    if (!Array.isArray(slots) || slots.length !== 8) return false;
    if (activeSlot != null && (!Number.isInteger(activeSlot) || !slots[activeSlot])) return false;
    return slots.every((slot) => {
        if (slot === null) return true;
        if (typeof slot?.name !== "string") return false;
        if (game.engine === "tribes")
            return (
                /^[ -z]{0,20}$/.test(slot.name) &&
                countTribes(slot.campaign, game.levelCount) !== null
            );
        return /^[ -~]{0,17}$/.test(slot.name) && countChronicles(slot.campaign) !== null;
    });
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
        return null;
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

function countTribes(campaign, total) {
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
        return null;
    // Match TribesProgress.completion: any recorded survivors or medal completes that level.
    return campaign.records.filter((record) => record.saved !== 0 || record.medal !== 0).length;
}

function countChronicles(campaign) {
    const tribes = campaign?.tribes;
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
        return null;
    // Named slots are snapshots. The library displays the currently loaded campaign only.
    return tribes.reduce(
        (total, tribe) => total + tribe.levels.filter((count) => count > 0).length,
        0,
    );
}
