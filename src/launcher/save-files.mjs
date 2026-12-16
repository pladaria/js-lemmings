import { GAMES } from "../catalog.mjs";
import { progressKey, validGameSave } from "./progress.mjs";

const gamesByKey = new Map(
    GAMES.filter((game) => game.supported).map((game) => [progressKey(game), game]),
);

export function exportSaves(storage) {
    const saves = {};
    for (const [key, game] of gamesByKey) {
        let raw = storage.getItem(key);
        if (raw == null && game.progress?.legacyKey) raw = storage.getItem(game.progress.legacyKey);
        if (raw == null) continue;
        const saved = JSON.parse(raw);
        if (!validGameSave(game, saved)) throw new Error(`Invalid save for ${game.title}`);
        saves[key] = saved;
    }
    return Object.keys(saves).length ? JSON.stringify(saves) : null;
}

export function importSaves(text, storage) {
    const saves = JSON.parse(text);
    if (!saves || typeof saves !== "object" || Array.isArray(saves) || !Object.keys(saves).length)
        throw new Error("Expected a non-empty saved games file");

    // Validate the entire file before touching any of the current saves.
    for (const [key, game] of gamesByKey) {
        const legacyKey = game.progress?.legacyKey;
        if (!legacyKey || !Object.hasOwn(saves, legacyKey)) continue;
        if (!Object.hasOwn(saves, key)) saves[key] = saves[legacyKey];
        delete saves[legacyKey];
    }
    const changes = Object.entries(saves).map(([key, saved]) => {
        const game = gamesByKey.get(key);
        if (!game || !validGameSave(game, saved)) throw new Error("Invalid saved game");
        return { key, previous: storage.getItem(key), next: JSON.stringify(saved) };
    });

    // localStorage has no transactions. Undo completed writes if a later one hits the quota.
    const written = [];
    try {
        for (const change of changes) {
            storage.setItem(change.key, change.next);
            written.push(change);
        }
    } catch (error) {
        for (const { key, previous } of written.reverse()) {
            if (previous == null) storage.removeItem(key);
            else storage.setItem(key, previous);
        }
        throw error;
    }
}

export function bindSaveControls(controls) {
    const input = controls.querySelector("[name=saveFile]");
    const message = controls.querySelector("#save-message");
    controls.querySelector("[name=exportSaves]").addEventListener("click", () => {
        message.textContent = "";
        try {
            const json = exportSaves(localStorage);
            if (!json) {
                message.textContent = "No saved games to export yet.";
                return;
            }
            const link = document.createElement("a");
            link.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
            link.download = "js-lemmings-saves.json";
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 1000);
        } catch (error) {
            console.error("Unable to export saved games", error);
            message.textContent = "Could not export saved games.";
        }
    });
    controls.querySelector("[name=importSaves]").addEventListener("click", () => {
        message.textContent = "";
        input.value = "";
        input.click();
    });
    input.addEventListener("change", async () => {
        const [file] = input.files;
        if (!file) return;
        try {
            importSaves(await file.text(), localStorage);
            window.location.reload();
        } catch (error) {
            console.error("Unable to import saved games", error);
            message.textContent =
                "Could not import saved games. Check the file and browser storage.";
        }
    });
}
