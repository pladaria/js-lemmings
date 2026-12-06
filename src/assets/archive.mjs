/**
 * Reader for the backward-compressed resource container.
 * The 10-byte header is big endian; the payload is read from the end.
 * Format reference: semantic pseudocode, 0000:1baf / 0000:1ca3.
 */
const HEADER_SIZE = 10;
const MAX_OUTPUT_BYTES = 16 * 1024 * 1024;

class ReverseBits {
    constructor(bytes, initialBits) {
        this.bytes = bytes;
        this.position = bytes.length - 1;
        this.value = bytes[this.position];
        this.remaining = initialBits;
    }

    read(count) {
        let result = 0;
        for (let i = 0; i < count; i++) {
            if (this.remaining === 0) {
                if (--this.position < 0) throw new Error("Truncated bit stream");
                this.value = this.bytes[this.position];
                this.remaining = 8;
            }
            result = (result << 1) | (this.value & 1);
            this.value >>>= 1;
            this.remaining--;
        }
        return result;
    }
}

export function decodeBlock(payload, initialBits, outputSize) {
    if (
        !Number.isInteger(initialBits) ||
        initialBits < 0 ||
        initialBits > 8 ||
        !Number.isInteger(outputSize) ||
        outputSize < 0 ||
        outputSize > MAX_OUTPUT_BYTES ||
        !(payload instanceof Uint8Array) ||
        (outputSize && !payload.length)
    ) {
        throw new Error("Invalid block header");
    }
    const output = new Uint8Array(outputSize);
    const bits = new ReverseBits(payload, initialBits);
    let cursor = output.length;

    function literals(count) {
        if (count > cursor) throw new Error("Literal sequence exceeds block size");
        while (count--) output[--cursor] = bits.read(8);
    }

    function copy(count, offsetBits) {
        const distance = bits.read(offsetBits) + 1;
        if (count > cursor || cursor - 1 + distance >= output.length) {
            throw new Error("Back reference outside block");
        }
        while (count--) {
            cursor--;
            output[cursor] = output[cursor + distance];
        }
    }

    while (cursor > 0) {
        if (bits.read(1) === 0) {
            if (bits.read(1)) copy(2, 8);
            else literals(bits.read(3) + 1);
        } else {
            switch (bits.read(2)) {
                case 0:
                    copy(3, 9);
                    break;
                case 1:
                    copy(4, 10);
                    break;
                case 2:
                    copy(bits.read(8) + 1, 12);
                    break;
                case 3:
                    literals(bits.read(8) + 9);
                    break;
            }
        }
    }
    return output;
}

export function readArchive(input) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const sections = [];
    for (let offset = 0; offset < bytes.length;) {
        if (bytes.length - offset < HEADER_SIZE) throw new Error("Incomplete archive header");
        const initialBits = view.getUint8(offset);
        const checksum = view.getUint8(offset + 1);
        const outputSize = view.getUint32(offset + 2);
        const compressedSize = view.getUint32(offset + 6);
        if (compressedSize < HEADER_SIZE || compressedSize > bytes.length - offset) {
            throw new Error(`Invalid block size at ${offset}`);
        }
        const payload = bytes.subarray(offset + HEADER_SIZE, offset + compressedSize);
        let actualChecksum = 0;
        for (const byte of payload) actualChecksum ^= byte;
        if (actualChecksum !== checksum) throw new Error(`Invalid checksum at ${offset}`);
        sections.push({
            offset,
            compressedSize,
            outputSize,
            checksum,
            data: decodeBlock(payload, initialBits, outputSize),
        });
        offset += compressedSize;
    }
    return sections;
}
