import { BinaryReader } from "../assets/binary.mjs";

const HEADER_BYTES = 0x186;
const TRACK_HEADER_BYTES = 6;

/** HMIMIDIR uses little-endian delta quantities whose high bit terminates the quantity. */
function readDelta(reader, state, end) {
    let value = 0;
    for (let shift = 0; shift < 35; shift += 7) {
        if (state.position >= end) throw new Error(`${reader.name}: incomplete event delta`);
        const byte = reader.u8(state.position++);
        value += (byte & 127) * 2 ** shift;
        if (byte & 128) return value;
    }
    throw new Error(`${reader.name}: event delta overflow`);
}

function readMidiLength(reader, state, end) {
    let value = 0;
    for (let byteIndex = 0; byteIndex < 4; byteIndex++) {
        if (state.position >= end) throw new Error(`${reader.name}: incomplete event length`);
        const byte = reader.u8(state.position++);
        value = value * 128 + (byte & 127);
        if (!(byte & 128)) return value;
    }
    throw new Error(`${reader.name}: event length overflow`);
}

/** Data-only decoding of Chronicles' old HMI variant; no DOS code or hardware drivers execute. */
export function readHmiSong(input, name = "HMI song") {
    const reader = new BinaryReader(input, name);
    reader.require(0, HEADER_BYTES);
    if (reader.text(0, 8) !== "HMIMIDIR") throw new Error(`${name}: unsupported HMI variant`);
    const dataEnd = reader.u32(10);
    reader.require(HEADER_BYTES, dataEnd - HEADER_BYTES);
    const trackCount = reader.u16(26);
    const tracks = [];
    let cursor = HEADER_BYTES;
    for (let index = 0; index < trackCount; index++) {
        reader.require(cursor, TRACK_HEADER_BYTES);
        const id = reader.u16(cursor),
            length = reader.u16(cursor + 2);
        const route = reader.u16(cursor + 4);
        if (length < TRACK_HEADER_BYTES || cursor + length > dataEnd)
            throw new Error(`${name}: invalid track ${index} length`);
        const end = cursor + length,
            state = { position: cursor + TRACK_HEADER_BYTES };
        const events = [];
        const eventOffsets = new Map();
        let tick = 0,
            runningStatus = null;
        while (state.position < end) {
            eventOffsets.set(state.position - cursor - TRACK_HEADER_BYTES, events.length);
            tick += readDelta(reader, state, end);
            let status = reader.u8(state.position);
            if (status & 128) {
                state.position++;
                runningStatus = status;
            } else {
                if (runningStatus === null) throw new Error(`${name}: missing running status`);
                status = runningStatus;
            }
            let type = null,
                size;
            if (status === 255) {
                type = reader.u8(state.position++);
                size = readMidiLength(reader, state, end);
            } else if (status === 240 || status === 247) size = readMidiLength(reader, state, end);
            else {
                const command = status >>> 4;
                if (command < 8 || command > 14)
                    throw new Error(`${name}: unsupported event ${status}`);
                size = command === 12 || command === 13 ? 1 : 2;
            }
            if (state.position + size > end)
                throw new Error(`${name}: event crosses track boundary`);
            // HMI loop controllers intentionally use values above MIDI's ordinary 7-bit data range.
            const data = reader.slice(state.position, size);
            state.position += size;
            events.push({ tick, status, type, data });
        }
        const last = events.at(-1);
        if (!last || last.status !== 255 || last.type !== 47)
            throw new Error(`${name}: track ${index} has no end marker`);
        tracks.push({ id, route, events, endTick: tick, branches: [], eventOffsets });
        cursor = end;
    }
    if (cursor !== dataEnd) throw new Error(`${name}: song data length mismatch`);
    // The branch table follows the event streams. Its offsets address deltas relative to each
    // track's six-byte header; the saved program/controllers are restored on an HMI loop jump.
    let branchPosition = dataEnd + trackCount;
    reader.require(dataEnd, trackCount);
    for (let index = 0; index < trackCount; index++) {
        const track = tracks[index];
        for (let branch = 0; branch < reader.u8(dataEnd + index); branch++) {
            reader.require(branchPosition, 20);
            const eventIndex = track.eventOffsets.get(reader.u32(branchPosition));
            if (eventIndex === undefined) throw new Error(`${name}: invalid branch target`);
            const controllers = reader.slice(
                reader.u32(branchPosition + 12),
                reader.u8(branchPosition + 7),
            );
            if (controllers.length % 2) throw new Error(`${name}: invalid branch controllers`);
            track.branches.push({
                id: reader.u8(branchPosition + 4),
                program: reader.u8(branchPosition + 5),
                eventIndex,
                controllers,
            });
            branchPosition += 20;
        }
        delete track.eventOffsets;
    }
    return {
        tracks,
        divisionField: reader.u16(28),
        tickRateField: reader.u16(30),
        durationHint: reader.u16(32),
        endTick: Math.max(0, ...tracks.map((track) => track.endTick)),
        trailingData: reader.slice(dataEnd, reader.bytes.length - dataEnd),
    };
}
