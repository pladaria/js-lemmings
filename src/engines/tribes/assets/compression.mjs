import { BinaryReader } from "./binary.mjs";

/** Native GSCM dictionary-pair expansion, verified against LOAD:0763..0851. */
export function decodeResource(bytes) {
    if (String.fromCharCode(...bytes.subarray(0, 4)) !== "GSCM") return bytes;
    const input = new BinaryReader(bytes, 4);
    const length = input.u32();
    if (length > 16 * 1024 * 1024) throw new RangeError("Invalid GSCM decoded size");
    const output = new Uint8Array(length);
    let written = 0;
    while (written < length) {
        input.u8(); // Original block metadata; the DOS decoder also ignores this byte.
        const count = input.u16();
        if (count > 256) throw new RangeError("Invalid GSCM dictionary size");
        const symbols = input.take(count);
        const left = input.take(count);
        const right = input.take(count);
        const encoded = input.take(input.u16());
        const pending = [];
        for (const byte of encoded) {
            pending.push({ symbol: byte, limit: count });
            while (pending.length) {
                const { symbol, limit } = pending.pop();
                let entry = limit - 1;
                while (entry >= 0 && symbols[entry] !== symbol) entry--;
                if (entry >= 0) {
                    // Replacement pairs may only reference earlier dictionary entries.
                    pending.push({ symbol: right[entry], limit: entry });
                    pending.push({ symbol: left[entry], limit: entry });
                } else {
                    if (written === length) throw new RangeError("GSCM output exceeds its header");
                    output[written++] = symbol;
                }
            }
        }
        if (!encoded.length) throw new RangeError("Empty GSCM block before end of stream");
    }
    if (input.position !== input.end) throw new RangeError("Trailing GSCM block data");
    return output;
}
