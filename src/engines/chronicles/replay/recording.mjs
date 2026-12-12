import { BinaryReader } from "../assets/binary.mjs";
import { decodeReplayCommand, encodeReplayCommand, ReplayCommand } from "./commands.mjs";

const RECORD_BYTES = 8;
const MAX_TIMESTAMP = 2 ** 32 - 1;

function checkTimestamp(tick) {
    if (!Number.isInteger(tick) || tick < 0 || tick > MAX_TIMESTAMP)
        throw new RangeError("Invalid Chronicles replay timestamp");
}

/** The original REP contains a simulation timestamp and one packed input event per record. */
export function readChroniclesReplay(bytes) {
    const reader = new BinaryReader(bytes, "Chronicles replay");
    if (reader.bytes.length % RECORD_BYTES) throw new RangeError("Truncated Chronicles replay");
    const events = [];
    let previous = 0;
    for (let offset = 0; offset < reader.bytes.length; offset += RECORD_BYTES) {
        const tick = reader.u32(offset);
        if (tick < previous) throw new RangeError("Chronicles replay timestamps are out of order");
        events.push({
            tick,
            ...decodeReplayCommand(reader.u16(offset + 4), reader.u16(offset + 6)),
        });
        previous = tick;
    }
    return events;
}

export function writeChroniclesReplay(events) {
    const bytes = new Uint8Array(events.length * RECORD_BYTES),
        view = new DataView(bytes.buffer);
    let previous = 0;
    for (const [index, event] of events.entries()) {
        checkTimestamp(event.tick);
        if (event.tick < previous)
            throw new RangeError("Chronicles replay timestamps are out of order");
        const [argument, command] = encodeReplayCommand(event);
        view.setUint32(index * RECORD_BYTES, event.tick, true);
        view.setUint16(index * RECORD_BYTES + 4, argument, true);
        view.setUint16(index * RECORD_BYTES + 6, command, true);
        previous = event.tick;
    }
    return bytes;
}

/** Native recording/playback state. No segmented addresses or register state survive decoding. */
export class ChroniclesReplay {
    constructor(events = []) {
        // Validate and copy: playback may replace a recorded suffix after a player takes over.
        this.events = readChroniclesReplay(writeChroniclesReplay(events));
        this.tick = 0;
        this.index = 0;
        this.playing = false;
    }

    rewind() {
        this.tick = this.index = 0;
        this.playing = true;
    }

    /** Resident 96d9 admits overdue events and preserves the order of simultaneous actions. */
    next() {
        if (!this.playing) return null;
        const event = this.events[this.index];
        if (!event) {
            this.playing = false;
            return null;
        }
        if (event.tick > this.tick) return null;
        this.index++;
        return { ...event };
    }

    /** Overlay 2:1b99 advances after input, gated by pause, suspension and single stepping. */
    advance({ paused = false, suspended = false, singleStep = false } = {}) {
        if (!paused && !suspended && !singleStep) this.tick = (this.tick + 1) >>> 0;
    }

    record(command) {
        if (this.playing) return false;
        checkTimestamp(this.tick);
        const event = { ...command, tick: this.tick };
        encodeReplayCommand(event);
        const previous = this.events.at(-1);
        if (previous && previous.tick > event.tick)
            throw new RangeError("Chronicles replay timestamps are out of order");
        this.events.push(event);
        this.index = this.events.length;
        return true;
    }

    /** Retain actions already dispatched; input can take over without replaying the old suffix. */
    takeOver() {
        if (!this.playing) return;
        this.events.length = this.index;
        this.playing = false;
    }

    /** Original 915e appends the R scan code; it is not an implicit end-of-file marker. */
    export({ restart = true } = {}) {
        if (restart && this.playing)
            throw new Error("Stop playback before exporting a terminal restart");
        const events = this.events.map((event) => ({ ...event }));
        if (restart) events.push({ tick: this.tick, type: ReplayCommand.KEY, scanCode: 0x13 });
        return writeChroniclesReplay(events);
    }
}
