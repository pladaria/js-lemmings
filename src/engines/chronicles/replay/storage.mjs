import { JsonStore } from "../../../platform/storage.mjs";
import { ChroniclesReplay } from "./recording.mjs";
import { ReplayCommand } from "./commands.mjs";
import { ChroniclesKey } from "../input/keys.mjs";

function scope({ slot, levelId, adults = false }) {
    if (slot !== null && (!Number.isInteger(slot) || slot < 0 || slot > 7))
        throw new RangeError("Invalid Chronicles replay slot");
    const tribe = Math.floor(levelId / 100),
        level = levelId % 100;
    if (!Number.isInteger(levelId) || tribe < 0 || tribe > 2 || level < 1 || level > 30)
        throw new RangeError("Invalid Chronicles replay level");
    return `${slot === null ? "current" : slot}:${adults ? "adults" : "kids"}:${levelId}`;
}

export function validChroniclesReplays(saved) {
    if (saved?.version !== 1 || !Array.isArray(saved.recordings)) return false;
    try {
        const keys = new Set();
        for (const entry of saved.recordings) {
            const key = scope(entry);
            if (keys.has(key) || typeof entry.adults !== "boolean") return false;
            if (!Array.isArray(entry.events) || !entry.events.length) return false;
            new ChroniclesReplay(entry.events);
            keys.add(key);
        }
        return true;
    } catch {
        return false;
    }
}

/** Original per-user level/levad recordings, persisted as semantic JSON instead of DOS files. */
export class ChroniclesReplayStore {
    constructor({ storage, key = "js-lemmings.replays.the-lemmings-chronicles" } = {}) {
        this.store = new JsonStore(key, { storage });
        this.recordings = new Map();
        const saved = this.store.read();
        if (saved?.version !== 1 || !Array.isArray(saved.recordings)) return;
        for (const entry of saved.recordings) {
            try {
                const key = scope(entry);
                if (!Array.isArray(entry.events) || !entry.events.length) continue;
                const events = new ChroniclesReplay(entry.events).events;
                this.recordings.set(key, {
                    slot: entry.slot,
                    levelId: entry.levelId,
                    adults: Boolean(entry.adults),
                    events,
                });
            } catch {
                // A damaged recording must not prevent loading the remaining named saves.
            }
        }
    }

    has(selection) {
        return this.recordings.has(scope(selection));
    }

    read(selection) {
        const entry = this.recordings.get(scope(selection));
        return entry ? entry.events.map((event) => ({ ...event })) : null;
    }

    save(selection, recording) {
        const key = scope(selection),
            replay = new ChroniclesReplay(recording.events);
        replay.tick = recording.tick;
        const events = [
            ...replay.events,
            { tick: replay.tick, type: ReplayCommand.KEY, scanCode: ChroniclesKey.REPLAY },
        ];
        const verified = new ChroniclesReplay(events).events;
        this.recordings.set(key, {
            slot: selection.slot,
            levelId: selection.levelId,
            adults: Boolean(selection.adults),
            events: verified,
        });
        this.store.save({ version: 1, recordings: [...this.recordings.values()] });
    }
}
