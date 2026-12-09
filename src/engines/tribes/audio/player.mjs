import { MedReplay, CIA_CLOCK } from "./med.mjs";
import { PaulaMixer } from "./mixer.mjs";
import { SoundBlasterIntro } from "./intro.mjs";
import tables from "../../../games/lemmings-2/audio-data.generated.mjs";

/** Audio-clock transport shared by AudioWorklet, browser fallback and offline tests. */
export class TribesAudioPlayer {
    constructor(songs, samples, sampleRate, options = {}) {
        this.songs = songs;
        this.samples = new Map(samples.map((sample) => [sample.id, sample]));
        this.mixer = new PaulaMixer(sampleRate, options);
        this.intro = new SoundBlasterIntro(options.introSamples ?? [], sampleRate, options);
        this.sampleRate = sampleRate;
        this.frames = 0;
        this.musicEnabled = true;
        this.effectsEnabled = true;
        this.nextEffect = 65536 / CIA_CLOCK;
        this.soundActive = false;
        this.currentTune = null;
        this.pendingEffect = null;
    }
    command(message) {
        switch (message.type) {
            case "music":
                this.currentTune = message.id;
                this.startMusic();
                break;
            case "effect":
                if (this.effectsEnabled) this.effect(message.id);
                break;
            case "intro-effect":
                if (this.effectsEnabled) this.intro.play(message.id);
                break;
            case "settings":
                this.effectsEnabled = message.effects;
                if (!message.effects) this.intro.stop();
                if (this.musicEnabled !== message.music) {
                    this.musicEnabled = message.music;
                    if (message.music) this.startMusic();
                    else this.med?.stop();
                }
                break;
            case "stop-music":
                this.currentTune = null;
                if (this.med?.playing) this.med.stop();
                break;
            case "silence":
                this.currentTune = null;
                this.med?.stop();
                this.pendingEffect = null;
                this.mixer.silence();
                this.intro.stop();
                break;
        }
    }
    startMusic() {
        this.med?.stop();
        if (!this.musicEnabled || !this.songs[this.currentTune]) return;
        this.med = new MedReplay(this.songs[this.currentTune], this.mixer);
        this.nextMusic = this.frames / this.sampleRate + (this.med.timerPeriod + 1) / CIA_CLOCK;
    }
    effect(id) {
        const sample = this.samples.get(id),
            note = tables.effectNotes[id];
        if (!sample || !note) return;
        // 105fa/23cb2: one pending effect on channel 3; a new request replaces it.
        this.soundActive = true;
        this.mixer.stop(3);
        this.pendingEffect = {
            ...sample,
            period: tables.effectPeriods[note - 1],
            volume: 63,
            owner: "effects",
        };
    }
    effectTick() {
        if (!this.soundActive) return;
        // 23f80 restores the previous sample's repeat (silence for all supplied effects).
        const previous = this.activeEffect;
        this.mixer.loop(3, previous?.pcm, previous?.loopStart ?? 0, previous?.loopLength ?? 0);
        if (this.pendingEffect) {
            this.activeEffect = this.pendingEffect;
            this.mixer.start(3, this.pendingEffect);
            this.pendingEffect = null;
        }
    }
    render(left, right) {
        for (let frame = 0; frame < left.length; frame++, this.frames++) {
            const now = this.frames / this.sampleRate;
            // The original CIA handler services timer B (MED) before timer A (SoundPlayer).
            while (this.med?.playing && now >= this.nextMusic) {
                this.med.tick();
                this.nextMusic += (this.med.timerPeriod + 1) / CIA_CLOCK;
            }
            while (now >= this.nextEffect) {
                this.effectTick();
                this.nextEffect += 65536 / CIA_CLOCK;
            }
            this.mixer.sample(left, right, frame);
            const intro = this.intro.sample();
            left[frame] += intro;
            right[frame] += intro;
        }
    }
}
