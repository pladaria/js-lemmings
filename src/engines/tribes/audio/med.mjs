import tables from "../../../games/lemmings-2/audio-data.generated.mjs";

export const CIA_CLOCK = 709379;
const byte = (value) => value & 255;
const signedByte = (value) => (value << 24) >> 24;

export function legacyPeriod(tempo) {
    return tempo <= 10 ? tables.legacyTempos[tempo - 1] : Math.floor(470000 / tempo);
}

/** Native rules from the game's MED replay, especially 25460..259a8. */
export class MedReplay {
    constructor(song, output) {
        this.song = song;
        this.output = output;
        this.order = 0;
        this.row = 0;
        this.block = song.orders[0];
        this.speed = song.speed;
        this.counter = song.speed;
        this.timerPeriod = legacyPeriod(song.tempo);
        this.playing = true;
        // MED 25a92 scales track gains by (master - 20), then instrument volume by 1/256.
        this.channels = Array.from({ length: 4 }, (_, index) => ({
            note: 0,
            instrument: 0,
            volume: 0,
            period: 0,
            command: 0,
            parameter: 0,
            target: 0,
            slide: 0,
            hold: -1,
            holdFrames: 0,
            decay: 0,
            decayRate: 0,
            transpose: 0,
            scale: ((song.masterVolume - 20) * song.trackVolumes[index]) >> 4,
        }));
        output.filter = Boolean(song.flags & 1);
    }
    period(note, transpose = 0) {
        let index = signedByte(note + this.song.transpose + transpose - 1);
        while (index < 0) index += 12;
        if (index > 62) index -= 12;
        return tables.musicPeriods[index] ?? 0;
    }
    trigger(index) {
        const track = this.channels[index];
        const sample = this.song.instruments[track.instrument];
        this.output.stop(index);
        track.decay = 0;
        track.period = this.period(track.note, track.transpose);
        if (!sample) return;
        const looped = sample.loopLength > 2;
        this.output.prepare(index, {
            pcm: sample.pcm,
            offset: sample.offset,
            length: looped ? sample.loopStart || sample.loopLength : sample.length,
            loopStart: looped ? sample.loopStart : 0,
            loopLength: looped ? sample.loopLength : 0,
            period: track.period,
            volume: track.volume,
            owner: "music",
        });
    }
    decodeRow() {
        const pattern = this.song.patterns[this.block];
        let breakRow = false,
            jumped = false;
        for (let index = 0; index < 4; index++) {
            const at = this.row * 12 + index * 3,
                track = this.channels[index];
            const a = pattern.events[at],
                b = pattern.events[at + 1];
            let note = a & 63;
            const instrument = (b >> 4) + (a & 128 ? 16 : 0) + (a & 64 ? 32 : 0);
            if (instrument) {
                track.instrument = instrument - 1;
                const sample = this.song.instruments[track.instrument];
                track.volume = ((sample?.volume ?? 0) * track.scale) >> 8;
                track.transpose = sample?.transpose ?? 0;
                track.holdFrames = sample?.hold ?? 0;
                track.decayRate = sample?.decay ?? 0;
            }
            const command = (track.command = b & 15);
            const value = (track.parameter = pattern.events[at + 2]);
            if (command === 15) {
                if (value === 0) breakRow = true;
                else if (value <= 240) this.timerPeriod = legacyPeriod(value);
                else if (value === 242) {
                    track.note = note;
                    note = 0;
                } else if (value === 254) {
                    this.stop();
                    return;
                } else if (value === 255) {
                    this.output.stop(index);
                    continue;
                }
            } else if (command === 12) {
                const volume = this.song.flags & 16 ? value : (value >> 4) * 10 + (value & 15);
                track.volume = (volume * track.scale) >> 8;
            } else if (command === 9) this.speed = value;
            else if (command === 11) {
                this.order = value;
                breakRow = jumped = true;
            } else if (command === 3) {
                if (note) track.target = this.period(note, track.transpose);
                if (value) track.slide = value;
                continue;
            }
            if (note) {
                track.note = note;
                track.hold = track.holdFrames || -1;
                this.trigger(index);
            }
        }
        this.row++;
        if (this.row >= pattern.rows || breakRow) {
            this.row = 0;
            if (!jumped) this.order++;
            if (this.order >= this.song.orders.length) this.order = 0;
            this.block = this.song.orders[this.order];
        }
        // Look ahead for MED's hold/release continuation (2571a..25754).
        const next = this.song.patterns[this.block];
        for (let index = 0; index < 4; index++) {
            const track = this.channels[index],
                at = this.row * 12 + index * 3;
            if (track.hold < 0) continue;
            const note = next.events[at] & 63,
                event = next.events[at + 1];
            if ((!note && event & 240) || (note && (event & 15) === 3))
                track.hold = signedByte(track.hold + this.speed);
        }
    }
    tick() {
        if (!this.playing) return;
        this.counter = byte(this.counter + 1);
        let rowDecoded = false;
        if (this.counter >= this.speed) {
            this.counter = 0;
            this.decodeRow();
            rowDecoded = true;
        }
        if (!this.playing) return;
        if (!(rowDecoded && this.song.flags & 32)) {
            const phase = rowDecoded ? 0 : this.counter;
            for (let index = 0; index < 4; index++) this.effect(index, phase);
        }
        this.output.commit();
    }
    effect(index, phase) {
        const track = this.channels[index],
            value = track.parameter;
        if (track.hold >= 0 && --track.hold < 0) {
            track.decay = track.decayRate;
            if (!track.decay) this.output.stop(index);
        }
        if (track.decay) {
            track.volume = Math.max(0, track.volume - track.decay);
            if (!track.volume) track.decay = 0;
            this.output.volume(index, track.volume);
        }
        let period = 0;
        switch (track.command) {
            case 0:
                if (!value) return;
                period = this.period(
                    track.note + [value & 15, value >> 4, 0][phase % 3],
                    track.transpose,
                );
                break;
            case 1:
                period = track.period = Math.max(113, (track.period - value) & 65535);
                break;
            case 2:
                period = track.period = (track.period + value) & 65535;
                break;
            case 3:
                if (track.target) {
                    const direction = track.period > track.target ? -1 : 1;
                    track.period += direction * track.slide;
                    if (direction * (track.period - track.target) >= 0) {
                        track.period = track.target;
                        track.target = 0;
                    }
                    period = track.period;
                }
                break;
            case 12:
                break;
            case 15:
                if (
                    ((value === 241 || value === 242) && phase === 3) ||
                    (value === 243 && phase & 6)
                )
                    this.trigger(index);
                else if (value === 248) this.output.filter = false;
                else if (value === 249) this.output.filter = true;
                return;
            default:
                return;
        }
        if (period) this.output.period(index, period);
        this.output.volume(index, track.volume);
    }
    stop() {
        this.playing = false;
        for (let index = 0; index < 4; index++) this.output.stop(index);
    }
}
