import { JsonStore } from "../../platform/storage.mjs";

function rescueStore(id, storage) {
    return new JsonStore("js-lemmings.progress." + id, {
        storage,
        legacyKey: id === "revolution" ? "js-lemmings.progress.revolution-2000" : null,
    });
}

export function recordRescue(id, index, saved, storage) {
    const store = rescueStore(id, storage);
    const prior = store.read();
    const best = prior?.version === 1 ? { ...prior.best } : {};
    if ((best[index] ?? 0) >= saved) return;
    best[index] = saved;
    store.save({ ...prior, version: 1, best });
}

export function readRescues(id, storage) {
    const saved = rescueStore(id, storage).read();
    return saved?.version === 1 ? { ...saved.best } : {};
}

export function resetRescues(id, storage) {
    rescueStore(id, storage).save({ version: 1, best: {} });
}

// 00485e81 saves this flag before playing CONGRATS.AVI.
export function markEndingPlayed(id, storage) {
    const store = rescueStore(id, storage);
    const saved = store.read();
    if (!saved || saved.endingPlayed) return false;
    store.save({ ...saved, endingPlayed: true });
    return true;
}
