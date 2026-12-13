import { BinaryReader } from "./binary.mjs";

const FLI_MAGIC = 0xaf11;
const FRAME_MAGIC = 0xf1fa;
export const FLI_HEADER_BYTES = 128;
export const FRAME_HEADER_BYTES = 16;
const Chunk = Object.freeze({ PALETTE: 11, DELTA: 12, BLACK: 13, RUNS: 15, COPY: 16 });

export function frameLength(reader, position, index) {
    const length = reader.u32(position);
    // Bound allocations before reading. The largest original frame is 64,796 bytes.
    if (length < FRAME_HEADER_BYTES || length > 65536 || reader.u16(position + 4) !== FRAME_MAGIC)
        throw new Error(`Invalid FLI frame ${index}`);
    return length;
}

/** Shared VGA state for local files and streamed movies. */
export class FliDecoder {
    readHeader(bytes) {
        const reader = new BinaryReader(bytes, "Chronicles FLI movie");
        reader.require(0, FLI_HEADER_BYTES);
        if (reader.u16(4) !== FLI_MAGIC || reader.u16(12) !== 8)
            throw new Error("Unsupported Chronicles movie format");
        this.width = reader.u16(8);
        this.height = reader.u16(10);
        if (this.width !== 320 || this.height !== 200)
            throw new Error("Unexpected Chronicles movie dimensions");
        this.frameCount = reader.u16(6);
        this.frameDuration = (reader.u16(16) * 1000) / 70;
        if (!this.frameCount || !this.frameDuration)
            throw new Error("Invalid Chronicles movie timing");
        this.pixels = new Uint8Array(this.width * this.height);
        this.palette = new Uint8Array(256 * 3);
        this.reset();
    }

    reset() {
        this.index = -1;
        this.pixels.fill(0);
        this.palette.fill(0);
    }

    /** Pixel/palette buffers belong to the decoder and are reused by the next frame. */
    decodeFrame(bytes) {
        const frame = new BinaryReader(bytes, `FLI frame ${++this.index}`);
        const count = frame.u16(6);
        let cursor = FRAME_HEADER_BYTES;
        for (let index = 0; index < count; index++) {
            const size = frame.u32(cursor),
                type = frame.u16(cursor + 4);
            if (size < 6) throw new RangeError("Invalid FLI chunk length");
            const chunk = new BinaryReader(frame.slice(cursor + 6, size - 6), "FLI chunk");
            if (type === Chunk.PALETTE) this.readPalette(chunk);
            else if (type === Chunk.RUNS) this.readRuns(chunk);
            else if (type === Chunk.DELTA) this.readDelta(chunk);
            else if (type === Chunk.COPY) {
                // Original movies underreport COPY chunks by two bytes. The DOS player at
                // overlay 1, 4f60:0bbb copies width * height bytes from the enclosing frame.
                this.pixels.set(frame.slice(cursor + 6, this.pixels.length));
            } else if (type === Chunk.BLACK) this.pixels.fill(0);
            else throw new Error(`Unsupported FLI chunk ${type}`);
            cursor += size;
        }
        return {
            width: this.width,
            height: this.height,
            pixels: this.pixels,
            palette: this.palette,
            paletteBits: 6,
        };
    }

    readPalette(reader) {
        let position = 2,
            color = 0;
        for (let packet = 0; packet < reader.u16(0); packet++) {
            color += reader.u8(position++);
            const count = reader.u8(position++) || 256;
            if (color + count > 256) throw new RangeError("FLI palette packet exceeds 256 colors");
            for (let component = 0; component < count * 3; component++)
                this.palette[color * 3 + component] = reader.u8(position++) & 63;
            color += count;
        }
    }

    readRuns(reader) {
        let position = 0;
        for (let y = 0; y < this.height; y++) {
            // Some encoders do not maintain the packet count. The decoded row width is definitive.
            reader.u8(position++);
            let x = 0;
            while (x < this.width) {
                const run = reader.i8(position++),
                    count = Math.abs(run);
                if (!count || x + count > this.width)
                    throw new RangeError("Invalid FLI full-frame run");
                const destination = y * this.width + x;
                if (run > 0) {
                    const color = reader.u8(position++);
                    this.pixels.fill(color, destination, destination + count);
                } else {
                    this.pixels.set(reader.slice(position, count), destination);
                    position += count;
                }
                x += count;
            }
        }
    }

    readDelta(reader) {
        const first = reader.u16(0),
            lines = reader.u16(2);
        if (first + lines > this.height) throw new RangeError("FLI delta exceeds image height");
        let position = 4;
        for (let y = first; y < first + lines; y++) {
            const packets = reader.u8(position++);
            let x = 0;
            for (let packet = 0; packet < packets; packet++) {
                x += reader.u8(position++);
                const run = reader.i8(position++),
                    count = Math.abs(run);
                if (x + count > this.width) throw new RangeError("FLI delta exceeds row width");
                const destination = y * this.width + x;
                if (run < 0) {
                    const color = reader.u8(position++);
                    this.pixels.fill(color, destination, destination + count);
                } else {
                    this.pixels.set(reader.slice(position, count), destination);
                    position += count;
                }
                x += count;
            }
        }
    }
}

/** Seekable file reader for offline tools and frame-by-frame verification. */
export class ChroniclesMovie extends FliDecoder {
    constructor(input) {
        super();
        this.readHeader(input);
        const reader = new BinaryReader(input, "Chronicles FLI movie");
        this.frames = [];
        let position = FLI_HEADER_BYTES;
        for (let index = 0; index < this.frameCount; index++) {
            const length = frameLength(reader, position, index);
            this.frames.push(reader.slice(position, length));
            position += length;
        }
        // The FLI header excludes the ring frame. It is not another scene in the movie.
        this.ringFrame = reader.slice(position, reader.bytes.length - position);
    }

    next() {
        if (this.index + 1 >= this.frameCount) return null;
        return this.decodeFrame(this.frames[this.index + 1]);
    }
}
