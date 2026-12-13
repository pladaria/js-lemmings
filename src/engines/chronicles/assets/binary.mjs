/** Bounded little-endian resource access; offsets always refer to data, never CPU memory. */
export class BinaryReader {
    constructor(input, name = "Chronicles resource") {
        this.bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
        this.view = new DataView(this.bytes.buffer, this.bytes.byteOffset, this.bytes.byteLength);
        this.name = name;
    }

    require(offset, length) {
        if (
            !Number.isSafeInteger(offset) ||
            !Number.isSafeInteger(length) ||
            offset < 0 ||
            length < 0 ||
            offset + length > this.bytes.length
        ) {
            throw new RangeError(`${this.name}: truncated data at ${offset} (${length} bytes)`);
        }
    }

    u8(offset) {
        this.require(offset, 1);
        return this.view.getUint8(offset);
    }
    i8(offset) {
        this.require(offset, 1);
        return this.view.getInt8(offset);
    }
    u16(offset) {
        this.require(offset, 2);
        return this.view.getUint16(offset, true);
    }
    i16(offset) {
        this.require(offset, 2);
        return this.view.getInt16(offset, true);
    }
    u32(offset) {
        this.require(offset, 4);
        return this.view.getUint32(offset, true);
    }
    slice(offset, length) {
        this.require(offset, length);
        return this.bytes.subarray(offset, offset + length);
    }
    text(offset, length) {
        const bytes = this.slice(offset, length);
        const end = bytes.indexOf(0);
        return new TextDecoder("ascii").decode(end < 0 ? bytes : bytes.subarray(0, end));
    }
}
