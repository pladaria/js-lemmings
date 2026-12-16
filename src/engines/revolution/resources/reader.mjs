export class Reader {
    constructor(bytes) {
        this.bytes = bytes;
        this.data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        this.position = 0;
    }
    word() {
        const value = this.data.getUint32(this.position, true);
        this.position += 4;
        return value;
    }
    double() {
        const value = this.data.getFloat64(this.position, true);
        this.position += 8;
        return value;
    }
    block() {
        const size = this.word();
        const start = this.position;
        this.position += size;
        if (this.position > this.bytes.length) throw new RangeError("Truncated Revolution data");
        return this.bytes.subarray(start, this.position);
    }
}
