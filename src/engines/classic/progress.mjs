import { JsonStore } from "../../platform/storage.mjs";
export class ProgressStore {
    constructor({ gameId, levelCount, musicCount, key, legacyKey = null }, storage) {
        this.levelCount = levelCount;
        this.store = new JsonStore(key ?? `js-lemmings.progress.${gameId}`, {
            storage,
            legacyKey,
        });
        this.value = {
            version: 1,
            level: 0,
            unlocked: 0,
            best: {},
            audio: 3,
            variant: 0,
            inputMode: "Mouse",
            musicIndex: 0,
            advanceMusic: false,
        };
        try {
            const saved = this.store.read();
            if (
                saved?.version !== 1 ||
                !Number.isInteger(saved.level) ||
                saved.level < 0 ||
                saved.level >= levelCount
            )
                return;
            this.value.level = saved.level;
            this.value.unlocked = Math.max(
                0,
                Math.min(levelCount - 1, Number(saved.unlocked) || 0),
            );
            if ([0, 1, 3].includes(saved.audio)) this.value.audio = saved.audio;
            if (
                Number.isInteger(saved.musicIndex) &&
                saved.musicIndex >= 0 &&
                saved.musicIndex < musicCount
            )
                this.value.musicIndex = saved.musicIndex;
            this.value.advanceMusic = saved.advanceMusic === true;
            if (Number.isInteger(saved.variant) && saved.variant >= 0 && saved.variant < 16)
                this.value.variant = saved.variant;
            if (["Mouse", "Joystick", "Keyboard"].includes(saved.inputMode))
                this.value.inputMode = saved.inputMode;
            for (const [level, percent] of Object.entries(saved.best ?? {})) {
                if (
                    /^\d+$/.test(level) &&
                    Number(level) < levelCount &&
                    Number.isInteger(percent) &&
                    percent >= 0 &&
                    percent <= 100
                )
                    this.value.best[level] = percent;
            }
            if (this.store.legacy) this.save();
        } catch {
            /* Unavailable or corrupt storage must not prevent playing. */
        }
    }
    save() {
        this.store.save(this.value);
    }
    select(level) {
        this.value.level = level;
        this.save();
    }
    complete(level, percent) {
        this.value.best[level] = Math.max(percent, this.value.best[level] ?? 0);
        this.value.unlocked = Math.max(
            this.value.unlocked,
            Math.min(this.levelCount - 1, level + 1),
        );
        this.select((level + 1) % this.levelCount);
    }
}
