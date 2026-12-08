/** Bounded reads of the Tribes resource formats, independent of host byte order. */
export class BinaryReader {
    constructor(bytes, position = 0, end = bytes.length) {
        if (
            !Number.isInteger(position) ||
            !Number.isInteger(end) ||
            position < 0 ||
            end < position ||
            end > bytes.length
        )
            throw new RangeError("Invalid Tribes resource bounds");
        this.bytes = bytes;
        this.position = position;
        this.end = end;
    }
    require(length) {
        if (!Number.isInteger(length) || length < 0 || this.position + length > this.end)
            throw new RangeError(`Truncated Tribes resource at byte ${this.position}`);
    }
    u8() {
        this.require(1);
        return this.bytes[this.position++];
    }
    u16() {
        return this.u8() | (this.u8() << 8);
    }
    i16() {
        const value = this.u16();
        return value < 0x8000 ? value : value - 0x10000;
    }
    u32() {
        return (this.u16() + this.u16() * 0x10000) >>> 0;
    }
    be32() {
        return (this.u8() * 0x1000000 + (this.u8() << 16) + (this.u8() << 8) + this.u8()) >>> 0;
    }
    take(length) {
        this.require(length);
        const result = this.bytes.subarray(this.position, this.position + length);
        this.position += length;
        return result;
    }
    text(length) {
        return String.fromCharCode(...this.take(length));
    }
}
