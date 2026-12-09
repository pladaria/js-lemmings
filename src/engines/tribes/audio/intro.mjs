const FIRST_CUE = 54;
const LAST_CUE = 78;
const BANK_HEADER = 512;
const VOC_SIGNATURE = "Creative Voice File\x1a";

/** SBLAST.VOC is an offset table followed by individual Creative Voice files. */
export function readIntroSamples(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const samples = [];
    if (bytes.length < BANK_HEADER) throw new RangeError("Truncated Sound Blaster bank");
    for (let id = FIRST_CUE; id <= LAST_CUE; id++) {
        const start = BANK_HEADER + view.getUint32(id * 4, true);
        const end = BANK_HEADER + view.getUint32((id + 1) * 4, true);
        if (start < BANK_HEADER || end > bytes.length || end - start < 33)
            throw new RangeError("Invalid intro sample bounds");
        const signature = String.fromCharCode(...bytes.subarray(start, start + 20));
        if (signature !== VOC_SIGNATURE) throw new Error("Expected Creative Voice File");
        const block = start + view.getUint16(start + 20, true);
        if (block < start + 26 || block + 6 > end) throw new RangeError("Invalid intro VOC header");
        const length = bytes[block + 1] | (bytes[block + 2] << 8) | (bytes[block + 3] << 16);
        if (bytes[block] !== 1 || bytes[block + 5] !== 0)
            throw new Error("Expected uncompressed mono 8-bit intro sample");
        // SBLAST:0171 reads a 16-bit block length and plays only the first sound block.
        if (length <= 2 || length > 65535 || block + 4 + length >= end)
            throw new RangeError("Invalid intro VOC block length");
        if (bytes[block + 4 + length] !== 0) throw new Error("Expected intro VOC terminator");
        samples.push({
            id,
            pcm: bytes.subarray(block + 6, block + 4 + length),
            timeConstant: bytes[block + 4],
        });
    }
    return samples;
}

/** DOS intro: one unsigned PCM voice, replaced immediately by each valid sound cue. */
export class SoundBlasterIntro {
    constructor(samples, sampleRate, { effectsVolume = 1 } = {}) {
        this.samples = new Map(samples.map((sample) => [sample.id, sample]));
        this.sampleRate = sampleRate;
        this.volume = effectsVolume;
        this.stop();
    }
    play(id) {
        // L2:4678 ignores cue 79 without interrupting the currently playing sample.
        const sample = this.samples.get(id);
        if (!sample || id === 79) return;
        this.active = sample;
        this.position = 0;
        // DSP command 40h uses a microsecond time constant, not an integer sample rate.
        this.increment = 1_000_000 / (256 - sample.timeConstant) / this.sampleRate;
    }
    stop() {
        this.active = null;
        this.position = 0;
    }
    sample() {
        if (!this.active) return 0;
        const value = ((this.active.pcm[Math.floor(this.position)] - 128) / 128) * this.volume;
        this.position += this.increment;
        // IntroPlayFX passes DH=1: a single playback, with no repeat or following VOC block.
        if (this.position >= this.active.pcm.length) this.active = null;
        return value;
    }
}
