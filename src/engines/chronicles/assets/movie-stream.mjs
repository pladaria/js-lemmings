import { openMovieSource } from "./movie-source.mjs";
import { BinaryReader } from "./binary.mjs";
import { FliDecoder, FLI_HEADER_BYTES, FRAME_HEADER_BYTES, frameLength } from "./movie.mjs";

const BUFFER_MS = 3000;

// Fetch chunks can end anywhere, including in the middle of a frame length or a palette packet.
class MovieBytes {
    constructor(stream) {
        this.reader = stream.getReader();
        this.remaining = new Uint8Array();
    }

    async read(length, prefix = null) {
        const bytes = new Uint8Array(length);
        if (prefix) bytes.set(prefix);
        let offset = prefix?.length ?? 0;
        while (offset < length) {
            if (!this.remaining.length) {
                const { done, value } = await this.reader.read();
                if (done) throw new RangeError("Truncated FLI movie");
                this.remaining = value;
            }
            const count = Math.min(length - offset, this.remaining.length);
            bytes.set(this.remaining.subarray(0, count), offset);
            this.remaining = this.remaining.subarray(count);
            offset += count;
        }
        return bytes;
    }

    async frame(index) {
        const header = await this.read(FRAME_HEADER_BYTES);
        const length = frameLength(new BinaryReader(header), 0, index);
        return this.read(length, header);
    }
}

/** Buffer encoded FLI frames. Only the displayed frame advances the VGA palette and pixels. */
export class ChroniclesMovieStream extends FliDecoder {
    constructor(repository, name, onBuffering) {
        super();
        this.onBuffering = onBuffering;
        this.queue = [];
        this.elapsed = 0;
        this.buffering = false;
        this.controller = new AbortController();
        this.parent = repository.controller.signal;
        this.cancel = () => {
            if (this.controller.signal.aborted) return;
            this.parent.removeEventListener("abort", this.cancel);
            this.controller.abort();
            this.bytes?.reader.cancel().catch(() => {});
            this.queue.length = 0;
            this.setBuffering(false);
        };
        this.parent.addEventListener("abort", this.cancel, { once: true });
        this.ready = this.open(repository, name).catch((error) => this.fail(error));
    }

    async open(repository, name) {
        const signal = this.controller.signal;
        const stream = await openMovieSource(repository, name, signal);
        this.bytes = new MovieBytes(stream);
        this.readHeader(await this.bytes.read(FLI_HEADER_BYTES));
        this.capacity = Math.ceil(BUFFER_MS / this.frameDuration);
        await this.fill();
        return signal.aborted ? null : this;
    }

    async fill() {
        while (this.queue.length < this.capacity && !this.controller.signal.aborted) {
            const index = this.index + 1 + this.queue.length;
            if (index >= this.frameCount) break;
            const frame = await this.bytes.frame(index);
            if (this.controller.signal.aborted) return;
            this.queue.push(frame);
            if (index + 1 === this.frameCount) {
                // Drain the unused ring frame and let the gzip decoder verify its trailer.
                while (!(await this.bytes.reader.read()).done) continue;
            }
        }
    }

    fail(error) {
        if (!this.controller.signal.aborted) {
            console.warn("Skipping unavailable Chronicles movie", error);
            this.cancel();
        }
        return null;
    }

    setBuffering(value) {
        if (this.buffering === value) return;
        this.buffering = value;
        this.onBuffering?.(value);
    }

    /** Hold both clocks during a stall. Resume with a full buffer or the remaining frames. */
    advance(milliseconds = 0) {
        if (this.controller.signal.aborted) return null;
        if (this.buffering && this.pending) return this.frame;
        if (!this.buffering) this.elapsed += milliseconds;
        this.setBuffering(false);
        while (!this.frame || this.elapsed >= this.frameDuration) {
            if (this.index + 1 >= this.frameCount) return null;
            if (!this.queue.length) {
                this.setBuffering(true);
                break;
            }
            if (this.frame) this.elapsed -= this.frameDuration;
            this.frame = this.decodeFrame(this.queue.shift());
        }
        if (
            !this.pending &&
            this.queue.length < this.capacity &&
            this.index + 1 + this.queue.length < this.frameCount
        ) {
            this.pending = this.fill()
                .catch((error) => this.fail(error))
                .finally(() => {
                    this.pending = null;
                });
        }
        return this.frame;
    }
}
