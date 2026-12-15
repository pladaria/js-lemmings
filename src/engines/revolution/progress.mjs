import { JsonStore } from "../../platform/storage.mjs";

export function recordRescue(id, index, saved, storage) {
    const store = new JsonStore("js-lemmings.progress." + id, { storage });
    const prior = store.read();
    const best = prior?.version === 1 ? { ...prior.best } : {};
    if ((best[index] ?? 0) >= saved) return;
    best[index] = saved;
    store.save({ version: 1, best });
}
