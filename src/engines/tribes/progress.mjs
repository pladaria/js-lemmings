import { JsonStore } from "../../platform/storage.mjs";

const TRIBES = 12;
const LEVELS_PER_TRIBE = 10;
const RECORD_COUNT = TRIBES * LEVELS_PER_TRIBE;

function emptyCampaign() {
    return {
        tribe: 1,
        level: 0,
        records: Array.from({ length: RECORD_COUNT }, () => ({ saved: 0, medal: 0 })),
    };
}

function validCampaign(value) {
    return (
        value &&
        Number.isInteger(value.tribe) &&
        value.tribe >= 0 &&
        value.tribe < TRIBES &&
        Number.isInteger(value.level) &&
        value.level >= 0 &&
        value.level < LEVELS_PER_TRIBE &&
        Array.isArray(value.records) &&
        value.records.length === RECORD_COUNT &&
        value.records.every(
            (record) =>
                record &&
                Number.isInteger(record.saved) &&
                record.saved >= 0 &&
                record.saved <= 60 &&
                Number.isInteger(record.medal) &&
                record.medal >= 0 &&
                record.medal <= 3,
        )
    );
}

function recordIndex(tribe, level) {
    if (
        !Number.isInteger(tribe) ||
        tribe < 0 ||
        tribe >= TRIBES ||
        !Number.isInteger(level) ||
        level < 0 ||
        level >= LEVELS_PER_TRIBE
    )
        throw new RangeError("Invalid Tribes campaign position");
    return tribe * LEVELS_PER_TRIBE + level;
}

function validSaveName(name) {
    // L2:2482 accepts spaces through lowercase z, including an empty submitted name.
    return typeof name === "string" && name.length <= 20 && !/[^ -z]/.test(name);
}

/** Twelve independent ten-level tribes and the original eight named save slots. */
export class TribesProgress {
    constructor({ storage, key = "js-lemmings.progress.lemmings-2" } = {}) {
        this.store = new JsonStore(key, { storage });
        this.campaign = emptyCampaign();
        this.slots = Array(8).fill(null);
        const saved = this.store.read();
        if (saved?.version !== 1) return;
        if (validCampaign(saved.campaign)) this.campaign = structuredClone(saved.campaign);
        if (Array.isArray(saved.slots) && saved.slots.length === 8)
            this.slots = saved.slots.map((slot) =>
                slot && validSaveName(slot.name) && validCampaign(slot.campaign)
                    ? structuredClone(slot)
                    : null,
            );
    }
    persist() {
        this.store.save({ version: 1, campaign: this.campaign, slots: this.slots });
    }
    resetCampaign() {
        this.campaign = emptyCampaign();
        this.persist();
    }
    select(tribe, level) {
        recordIndex(tribe, level);
        this.campaign.tribe = tribe;
        this.campaign.level = level;
        this.persist();
    }
    unlockedLevels(tribe) {
        recordIndex(tribe, 0);
        for (let level = 0; level < 9; level++)
            if (this.campaign.records[recordIndex(tribe, level)].saved === 0) return level + 1;
        return 10;
    }
    entryPopulation(tribe, level) {
        recordIndex(tribe, level);
        return level === 0 ? 60 : this.campaign.records[recordIndex(tribe, level - 1)].saved;
    }
    recordResult(tribe, level, saved, medal) {
        const index = recordIndex(tribe, level);
        const candidate = { ...this.campaign, records: this.campaign.records.slice() };
        candidate.records[index] = { saved, medal };
        if (!validCampaign(candidate)) throw new RangeError("Invalid Tribes result");
        const record = this.campaign.records[index];
        // L2:0c8d updates the medal along with a strictly better saved count.
        if (saved <= record.saved) return false;
        this.campaign.records[index] = { saved, medal };
        this.persist();
        return true;
    }
    tribeMedal(tribe) {
        recordIndex(tribe, 0);
        return Math.min(
            ...this.campaign.records
                .slice(tribe * 10, tribe * 10 + 10)
                .map((record) => record.medal),
        );
    }
    /** L2:0da6 starts at the first unsaved level, with the tenth level as the upper limit. */
    firstUnfinishedLevel(tribe) {
        recordIndex(tribe, 0);
        for (let level = 0; level < 9; level++)
            if (this.campaign.records[recordIndex(tribe, level)].saved === 0) return level;
        return 9;
    }
    canAward(tribe, level) {
        recordIndex(tribe, level);
        return (
            level === 9 &&
            this.campaign.records
                .slice(tribe * 10, tribe * 10 + 9)
                .every((record) => record.medal !== 0)
        );
    }
    /** L2:0bc0..0bef requires every level, twelve gold pieces and thirty final survivors each. */
    completion() {
        if (this.campaign.records.some((record) => record.saved === 0 && record.medal === 0))
            return null;
        for (let tribe = 0; tribe < 12; tribe++)
            if (this.tribeMedal(tribe) !== 3 || this.campaign.records[tribe * 10 + 9].saved < 30)
                return "tough";
        return "ark";
    }
    saveSlot(index, name) {
        this.checkSlot(index);
        if (!validSaveName(name))
            throw new RangeError("Save names may contain up to 20 characters from space through z");
        this.slots[index] = { name, campaign: structuredClone(this.campaign) };
        this.persist();
    }
    loadSlot(index) {
        this.checkSlot(index);
        if (!this.slots[index]) return false;
        this.campaign = structuredClone(this.slots[index].campaign);
        this.persist();
        return true;
    }
    checkSlot(index) {
        if (!Number.isInteger(index) || index < 0 || index >= 8)
            throw new RangeError("Invalid Tribes save slot");
    }
}

/** Browser-owned options; original machine/driver addresses have no browser equivalent. */
export class TribesPreferences {
    constructor({ storage, key = "js-lemmings.preferences.lemmings-2" } = {}) {
        this.store = new JsonStore(key, { storage });
        this.value = { input: "mouse", sensitivity: 1, music: true, effects: true, mono: false };
        const saved = this.store.read();
        if (saved?.version === 1) this.update(saved.value, false);
    }
    update(value, persist = true) {
        if (!value || typeof value !== "object") return;
        for (const key of ["music", "effects", "mono"])
            if (typeof value[key] === "boolean") this.value[key] = value[key];
        if (["mouse", "joystick"].includes(value.input)) this.value.input = value.input;
        if (Number.isInteger(value.sensitivity) && value.sensitivity >= 0 && value.sensitivity <= 2)
            this.value.sensitivity = value.sensitivity;
        if (persist) this.store.save({ version: 1, value: this.value });
    }
}
