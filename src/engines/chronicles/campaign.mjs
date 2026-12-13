import { CHRONICLES_TRIBES } from "./assets/levels.mjs";

export const LEVELS_PER_TRIBE = 30;
export const STARTING_POPULATION = 20;
export const TRIBE_COMPLETION_POPULATION = 50;
const MAX_SAVED_COUNT = 255;

const validCount = (value) => Number.isInteger(value) && value >= 0 && value <= MAX_SAVED_COUNT;

/** Resident f0fe and overlay 1:ade8. Each tribe carries survivors between its thirty levels. */
export class ChroniclesCampaign {
    constructor(saved = null) {
        this.tribes = CHRONICLES_TRIBES.map(({ id }) => ({
            id,
            population: STARTING_POPULATION,
            levels: Array(LEVELS_PER_TRIBE).fill(0),
        }));
        if (saved !== null) {
            if (
                !Array.isArray(saved?.tribes) ||
                saved.tribes.length !== this.tribes.length ||
                !saved.tribes.every(
                    (tribe, index) =>
                        tribe?.id === this.tribes[index].id &&
                        validCount(tribe.population) &&
                        Array.isArray(tribe.levels) &&
                        tribe.levels.length === LEVELS_PER_TRIBE &&
                        Array.from(tribe.levels).every(validCount),
                )
            )
                throw new RangeError("Invalid Chronicles campaign");
            this.tribes = structuredClone(saved.tribes);
        }
    }

    tribe(id) {
        const tribe = this.tribes.find((tribe) => tribe.id === id);
        if (!tribe) throw new RangeError("Invalid Chronicles tribe");
        return tribe;
    }

    level(tribe, level) {
        if (!Number.isInteger(level) || level < 1 || level > LEVELS_PER_TRIBE)
            throw new RangeError("Invalid Chronicles campaign level");
        return this.tribe(tribe).levels[level - 1];
    }

    previousPopulation(tribe, level) {
        this.level(tribe, level);
        return level === 1 ? this.tribe(tribe).population : this.level(tribe, level - 1);
    }

    /** Caller applies the frontend's eligibility checks before recording an actual campaign run. */
    recordResult(tribe, level, rescued, unreleased = 0) {
        const previous = this.level(tribe, level);
        if (!validCount(rescued) || !validCount(unreleased))
            throw new RangeError("Invalid Chronicles survivor count");
        // Resident 86c1 adds unreleased lemmings only after a rescue; the sum is a byte.
        const saved = rescued ? (rescued + unreleased) & MAX_SAVED_COUNT : 0;
        if (!saved || (level !== LEVELS_PER_TRIBE && saved <= previous)) return false;
        // The final level deliberately keeps the latest positive result, even if it is worse.
        this.tribe(tribe).levels[level - 1] = saved;
        return saved !== previous;
    }

    /** The original level-selection scan returns 31 after all thirty records are present. */
    firstUnfinished(tribe) {
        const record = this.tribe(tribe);
        if (!record.population) return 0;
        const index = record.levels.findIndex((count) => count === 0);
        return index < 0 ? LEVELS_PER_TRIBE + 1 : index + 1;
    }

    tribeComplete(tribe) {
        return this.level(tribe, LEVELS_PER_TRIBE) >= TRIBE_COMPLETION_POPULATION;
    }

    get completedLevels() {
        return this.tribes.reduce(
            (total, tribe) => total + tribe.levels.filter((count) => count > 0).length,
            0,
        );
    }

    toJSON() {
        return { tribes: structuredClone(this.tribes) };
    }
}
