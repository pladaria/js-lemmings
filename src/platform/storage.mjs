const KEY = "lemmings.vga.progress.v1";
export class ProgressStore {
    constructor(storage) {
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
            this.storage = storage ?? globalThis.localStorage;
            const saved = JSON.parse(this.storage.getItem(KEY));
            if (
                saved?.version !== 1 ||
                !Number.isInteger(saved.level) ||
                saved.level < 0 ||
                saved.level >= 120
            )
                return;
            this.value.level = saved.level;
            this.value.unlocked = Math.max(0, Math.min(119, Number(saved.unlocked) || 0));
            if ([0, 1, 3].includes(saved.audio)) this.value.audio = saved.audio;
            if (
                Number.isInteger(saved.musicIndex) &&
                saved.musicIndex >= 0 &&
                saved.musicIndex < 17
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
                    Number(level) < 120 &&
                    Number.isInteger(percent) &&
                    percent >= 0 &&
                    percent <= 100
                )
                    this.value.best[level] = percent;
            }
        } catch {
            /* Unavailable or corrupt storage must not prevent playing. */
        }
    }
    save() {
        try {
            this.storage?.setItem(KEY, JSON.stringify(this.value));
        } catch {
            /* A session remains playable when storage is denied or full. */
        }
    }
    select(level) {
        this.value.level = level;
        this.save();
    }
    complete(level, percent) {
        this.value.best[level] = Math.max(percent, this.value.best[level] ?? 0);
        this.value.unlocked = Math.max(this.value.unlocked, Math.min(119, level + 1));
        this.select((level + 1) % 120);
    }
}
