export const PAULA_CLOCK = 3546895;
const DMA_WAIT = 2 / 15625;
const SILENCE = new Int8Array(2);

/** Four shared PCM voices with sample/loop transitions and original stereo routing. */
export class PaulaMixer {
    constructor(sampleRate, { musicVolume = 0.75, effectsVolume = 1 } = {}) {
        this.sampleRate = sampleRate;
        this.musicVolume = musicVolume;
        this.effectsVolume = effectsVolume;
        this.time = 0;
        this.events = [];
        this.pending = new Map();
        this.filter = false;
        this.voices = Array.from({ length: 4 }, () => ({
            enabled: false,
            period: 0,
            volume: 0,
            position: 0,
            owner: "music",
            pcm: SILENCE,
            offset: 0,
            length: 2,
            loopStart: 0,
            loopLength: 2,
            loopPcm: SILENCE,
            looping: false,
        }));
        // Sample-and-hold PCM with a fixed reconstruction filter and switchable LED filter.
        this.fixedAlpha = 1 - Math.exp((-2 * Math.PI * 6000) / sampleRate);
        this.ledAlpha = 1 - Math.exp((-2 * Math.PI * 3300) / sampleRate);
        this.filters = Array.from({ length: 2 }, () => [0, 0, 0]);
    }
    stop(index) {
        this.voices[index].enabled = false;
        this.pending.delete(index);
        this.events = this.events.filter((event) => event.index !== index);
    }
    period(index, period) {
        this.voices[index].period = period;
    }
    volume(index, volume) {
        this.voices[index].volume = volume;
    }
    loop(index, pcm, start, length) {
        Object.assign(this.voices[index], {
            loopPcm: length ? pcm : SILENCE,
            loopStart: start,
            loopLength: length || 2,
        });
    }
    prepare(index, sample) {
        this.period(index, sample.period);
        this.volume(index, sample.volume);
        this.pending.set(index, sample);
    }
    start(index, sample) {
        Object.assign(this.voices[index], {
            enabled: true,
            position: 0,
            looping: false,
            pcm: sample.pcm,
            offset: sample.offset ?? 0,
            length: sample.length,
            owner: sample.owner,
            period: sample.period,
            volume: sample.volume,
            loopPcm: sample.pcm,
            loopStart: 0,
            loopLength: sample.length,
        });
    }
    commit() {
        for (const [index, sample] of this.pending) {
            this.events.push({ index, at: this.time + DMA_WAIT, sample });
            this.events.push({ index, at: this.time + DMA_WAIT * 2, loop: sample });
        }
        this.pending.clear();
        this.events.sort((a, b) => a.at - b.at);
    }
    silence() {
        for (let index = 0; index < 4; index++) this.stop(index);
        this.filters.forEach((state) => state.fill(0));
    }
    sample(left, right, frame) {
        while (this.events.length && this.events[0].at <= this.time) {
            const event = this.events.shift();
            if (event.sample) {
                // Period and volume may have changed since the pending note was prepared.
                this.start(event.index, {
                    ...event.sample,
                    period: this.voices[event.index].period,
                    volume: this.voices[event.index].volume,
                });
            } else
                this.loop(event.index, event.loop.pcm, event.loop.loopStart, event.loop.loopLength);
        }
        let leftSample = 0,
            rightSample = 0;
        for (let index = 0; index < 4; index++) {
            const voice = this.voices[index];
            if (!voice.enabled || !voice.period) continue;
            const length = voice.looping ? voice.loopLength : voice.length;
            if (!length) continue;
            if (voice.position >= length) {
                voice.position = (voice.position - length) % voice.loopLength;
                voice.looping = true;
            }
            const pcm = voice.looping ? voice.loopPcm : voice.pcm;
            const at = Math.floor(voice.position) + (voice.looping ? voice.loopStart : 0);
            const gain = voice.owner === "effects" ? this.effectsVolume : this.musicVolume;
            // Two channels per stereo side; Paula volumes are linear in the range 0..64.
            const value = ((((pcm[at] ?? 0) / 128) * Math.min(64, voice.volume)) / 64) * gain * 0.5;
            if (index === 0 || index === 3) leftSample += value;
            else rightSample += value;
            voice.position += PAULA_CLOCK / voice.period / this.sampleRate;
        }
        for (let channel = 0; channel < 2; channel++) {
            const state = this.filters[channel];
            state[0] += this.fixedAlpha * ((channel ? rightSample : leftSample) - state[0]);
            state[1] += this.ledAlpha * (state[0] - state[1]);
            state[2] += this.ledAlpha * (state[1] - state[2]);
            (channel ? right : left)[frame] = this.filter ? state[2] : state[0];
        }
        this.time += 1 / this.sampleRate;
    }
}
