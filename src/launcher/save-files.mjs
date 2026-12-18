import { GAMES } from "../catalog.mjs";
import { CHRONICLES_POINTER_SENSITIVITIES } from "../engines/chronicles/progress.mjs";
import { validChroniclesReplays } from "../engines/chronicles/replay/storage.mjs";
import { CursorMode } from "../engines/revolution/controls.mjs";
import revolution from "../games/revolution/configuration.mjs";
import { progressKey, validGameSave } from "./progress.mjs";

const boolean = (value) => typeof value === "boolean";
const volume = (value) => Number.isFinite(value) && value >= 0 && value <= 1;

// Older preferences may omit fields introduced in later versions.
function validFields(value, fields) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    const keys = Object.keys(value);
    return (
        keys.length > 0 &&
        keys.every((key) => Object.hasOwn(fields, key) && fields[key](value[key]))
    );
}

function validTribesPreferences(saved) {
    return (
        saved?.version === 1 &&
        validFields(saved.value, {
            input: (input) => ["mouse", "joystick"].includes(input),
            sensitivity: (value) => [0, 1, 2].includes(value),
            music: boolean,
            effects: boolean,
            mono: boolean,
        })
    );
}

function validChroniclesPreferences(saved) {
    return (
        saved?.version === 1 &&
        validFields(saved.value, {
            svgaMap: boolean,
            adults: boolean,
            effects: boolean,
            music: boolean,
            pointerSensitivity: (value) => CHRONICLES_POINTER_SENSITIVITIES.includes(value),
        })
    );
}

function validRevolutionSettings(saved) {
    return validFields(saved, {
        music: volume,
        effects: volume,
        enhancedGraphics: boolean,
        aspectRatio: (value) => ["4:3", "16:9"].includes(value),
        language: (value) =>
            Number.isInteger(value) && value >= 0 && value < revolution.locales.length,
        controls: (controls) =>
            validFields(controls, {
                showNames: boolean,
                reversed: boolean,
                mode: (value) => Object.values(CursorMode).includes(value),
            }),
    });
}

function validDisplaySettings(saved) {
    return validFields(saved, {
        aspectRatio: boolean,
        integerScale: boolean,
        crtEffect: boolean,
    });
}

function gameEntries(game) {
    const entries = [
        {
            key: progressKey(game),
            legacyKey: game.progress?.legacyKey,
            valid: (saved) => validGameSave(game, saved),
        },
    ];
    if (game.graphics !== "webgl2")
        entries.push({ key: `js-lemmings.settings.${game.id}`, valid: validDisplaySettings });
    const preferences = `js-lemmings.preferences.${game.id}`;
    if (game.engine === "tribes") {
        entries.push({ key: preferences, valid: validTribesPreferences });
    } else if (game.engine === "chronicles") {
        entries.push({ key: preferences, valid: validChroniclesPreferences });
        entries.push({ key: `js-lemmings.replays.${game.id}`, valid: validChroniclesReplays });
    } else if (game.engine === "revolution") {
        entries.push({
            key: `js-lemmings.settings.${game.id}`,
            legacyKey: "js-lemmings.settings.revolution-2000",
            valid: validRevolutionSettings,
        });
    }
    return entries;
}

const entries = GAMES.filter((game) => game.supported).flatMap((game) =>
    gameEntries(game).map((entry) => ({ ...entry, game })),
);

export function exportSaves(storage, gameId = null) {
    const saves = {};
    for (const { game, key, legacyKey, valid } of entries) {
        if (gameId !== null && game.id !== gameId) continue;
        let raw = storage.getItem(key);
        if (raw == null && legacyKey) raw = storage.getItem(legacyKey);
        if (raw == null) continue;
        const saved = JSON.parse(raw);
        if (!valid(saved)) throw new Error(`Invalid save for ${game.title}`);
        saves[key] = saved;
    }
    return Object.keys(saves).length ? JSON.stringify(saves) : null;
}

export function importSaves(text, storage) {
    const saves = JSON.parse(text);
    if (!saves || typeof saves !== "object" || Array.isArray(saves))
        throw new Error("Expected a saved games file");

    // A file can contain any combination of games, regardless of where it was opened.
    const changes = [];
    for (const { key, legacyKey, valid } of entries) {
        const source = Object.hasOwn(saves, key) ? key : legacyKey;
        if (!source || !Object.hasOwn(saves, source) || !valid(saves[source])) continue;
        changes.push({ key, previous: storage.getItem(key), next: JSON.stringify(saves[source]) });
    }
    if (!changes.length) throw new Error("Invalid saved game");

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
