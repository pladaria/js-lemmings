import { JsonStore } from "../../platform/storage.mjs";
import { ChroniclesCampaign, LEVELS_PER_TRIBE } from "./campaign.mjs";

export const CHRONICLES_SAVE_SLOTS = 8;
export const CHRONICLES_SAVE_NAME_LENGTH = 17;

function restoreCampaign(value) {
    if (!value || typeof value !== "object") return null;
    try {
        return new ChroniclesCampaign(value);
    } catch {
        return null;
    }
}

function checkSlot(index) {
    if (!Number.isInteger(index) || index < 0 || index >= CHRONICLES_SAVE_SLOTS)
        throw new RangeError("Invalid Chronicles save slot");
}

function validName(name) {
    return (
        typeof name === "string" &&
        name.length <= CHRONICLES_SAVE_NAME_LENGTH &&
        !/[^\x20-\x7e]/.test(name)
    );
}

/** Eight named snapshots, separate from the current campaign, as in overlay 1:035e..065a. */
export class ChroniclesProgress {
    constructor({ storage, key = "js-lemmings.progress.the-lemmings-chronicles" } = {}) {
        this.store = new JsonStore(key, { storage });
        this.campaign = new ChroniclesCampaign();
        this.slots = Array(CHRONICLES_SAVE_SLOTS).fill(null);
        this.activeSlot = null;
        const saved = this.store.read();
        if (saved?.version !== 1) return;
        this.campaign = restoreCampaign(saved.campaign) ?? this.campaign;
        if (Array.isArray(saved.slots) && saved.slots.length === CHRONICLES_SAVE_SLOTS)
            this.slots = Array.from(saved.slots, (slot) => {
                if (!validName(slot?.name)) return null;
                const campaign = restoreCampaign(slot.campaign);
                return campaign ? { name: slot.name, campaign: campaign.toJSON() } : null;
            });
        if (
            Number.isInteger(saved.activeSlot) &&
            saved.activeSlot >= 0 &&
            saved.activeSlot < CHRONICLES_SAVE_SLOTS &&
            this.slots[saved.activeSlot]
        )
            this.activeSlot = saved.activeSlot;
    }

    persist() {
        this.store.save({
            version: 1,
            campaign: this.campaign.toJSON(),
            slots: this.slots,
            activeSlot: this.activeSlot,
        });
    }

    resetCampaign() {
        this.campaign = new ChroniclesCampaign();
        this.activeSlot = null;
        this.persist();
    }

    canPlay(tribe, level) {
        this.campaign.level(tribe, level);
        return level <= this.campaign.firstUnfinished(tribe);
    }

    entryPopulation(tribe, level) {
        return this.campaign.previousPopulation(tribe, level);
    }

    recordResult(
        tribe,
        level,
        rescued,
        unreleased = 0,
        { learner = false, replay = false, adults = false } = {},
    ) {
        // Overlay 1:ade8 keeps Kids runs eligible even when learning or replaying. Adults
        // excludes both learner runs and replay IDs (which retain their 2000 prefix).
        this.campaign.level(tribe, level);
        if (adults && (learner || replay)) return false;
        const changed = this.campaign.recordResult(tribe, level, rescued, unreleased);
        if (changed) this.persist();
        return changed;
    }

    saveSlot(index, name) {
        checkSlot(index);
        if (!validName(name))
            throw new RangeError("Save names may contain up to 17 printable ASCII characters");
        this.slots[index] = { name, campaign: this.campaign.toJSON() };
        this.activeSlot = index;
        this.persist();
    }

    loadSlot(index) {
        checkSlot(index);
        const slot = this.slots[index];
        if (!slot) return false;
        this.campaign = new ChroniclesCampaign(slot.campaign);
        this.activeSlot = index;
        this.persist();
        return true;
    }

    slotSummary(index) {
        checkSlot(index);
        const slot = this.slots[index];
        if (!slot) return null;
        const campaign = new ChroniclesCampaign(slot.campaign);
        // Original 052b scans thirty bytes starting at each initial population byte. The map
        // labels consequently stop at 30, even when the thirtieth result has been recorded.
        return {
            name: slot.name,
            levels: campaign.tribes.map(({ id }) =>
                Math.min(LEVELS_PER_TRIBE, campaign.firstUnfinished(id)),
            ),
            completed: campaign.completedLevels,
        };
    }
}

export const CHRONICLES_POINTER_SENSITIVITIES = Object.freeze([15, 25, 40, 50, 75, 90, 100]);
export const CHRONICLES_DEFAULT_PREFERENCES = Object.freeze({
    svgaMap: false,
    adults: false,
    effects: true,
    music: true,
    pointerSensitivity: 50,
});

/** USER.DAT options; Adults/Kids is distinct from the per-level learner-mode flag. */
export class ChroniclesPreferences {
    constructor({ storage, key = "js-lemmings.preferences.the-lemmings-chronicles" } = {}) {
        this.store = new JsonStore(key, { storage });
        this.value = { ...CHRONICLES_DEFAULT_PREFERENCES };
        const saved = this.store.read();
        if (saved?.version === 1) this.update(saved.value, false);
    }

    update(value, persist = true) {
        if (!value || typeof value !== "object") return;
        for (const field of ["svgaMap", "adults", "effects", "music"])
            if (typeof value[field] === "boolean") this.value[field] = value[field];
        if (CHRONICLES_POINTER_SENSITIVITIES.includes(value.pointerSensitivity))
            this.value.pointerSensitivity = value.pointerSensitivity;
        if (persist) this.store.save({ version: 1, value: this.value });
    }
}
