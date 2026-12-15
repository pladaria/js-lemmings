// Patched executable 00467cf7. Lengths are packed low nibble first after the symbol count.
// Symbols describe integer bit lengths, not literal pixels.
function readCodebook(stream) {
    const header = stream.byte();
    if (!header) return null;
    const count = (header & 15) + 2;
    const lengths = [header >> 4];
    while (lengths.length < count) {
        const pair = stream.byte();
        lengths.push(pair & 15, pair >> 4);
    }
    const codes = new Map();
    let code = 2;
    for (let length = 1; length <= 15; length++) {
        for (let symbol = 0; symbol < count; symbol++) {
            if (lengths[symbol] === length) codes.set(code++, symbol);
        }
        code *= 2;
    }
    return codes;
}

// 00467c53 alternates literal runs with overlapping LZ copies. Each of the three
// integer streams can independently use canonical Huffman codes or a unary prefix.
function expandBlock(input, output) {
    let bit = 0;
    function bits(count) {
        if (bit + count > input.length * 8) throw new RangeError("Truncated Revolution bitmap");
        let value = 0;
        for (let i = 0; i < count; i++, bit++)
            value = value * 2 + ((input[bit >> 3] >> (7 - (bit & 7))) & 1);
        return value;
    }
    const stream = { byte: () => bits(8) };
    const literals = readCodebook(stream);
    const lengths = readCodebook(stream);
    const distances = readCodebook(stream);
    function integer(book) {
        if (!book) {
            let width = 0;
            while (bits(1)) if (++width > 16) throw new RangeError("Invalid run width");
            return (1 << width) + bits(width) - 1;
        }
        let code = 1;
        while (code < 65536) {
            code = code * 2 + bits(1);
            const width = book.get(code);
            if (width !== undefined)
                return width < 2 ? width : (1 << (width - 1)) + bits(width - 1);
        }
        throw new RangeError("Invalid Revolution prefix code");
    }
    let position = 0;
    while (position < output.length) {
        const run = integer(literals);
        if (position + run > output.length) throw new RangeError("Invalid literal count");
        for (let i = 0; i < run; i++) output[position++] = bits(8);
        if (position === output.length) break;
        const size = integer(lengths) + 2;
        const distance = integer(distances) + 1;
        if (distance > position || position + size > output.length)
            throw new RangeError("Invalid Revolution back reference");
        for (let i = 0; i < size; i++, position++) output[position] = output[position - distance];
    }
}

export function unpackBitmap(data) {
    if (data[0] === 66 && data[1] === 77) return data;
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const blocks = [];
    let size = 0;
    let offset = 1;
    for (let i = 0; i < data[0]; i++) {
        const length = view.getUint16(offset, true);
        const expanded = view.getUint16(offset + 2, true);
        const kind = data[offset + 4];
        if (length < 5 || offset + length > data.length || !expanded)
            throw new RangeError("Invalid Revolution bitmap block");
        blocks.push({ kind, expanded, source: data.subarray(offset + 5, offset + length) });
        size += expanded;
        offset += length;
    }
    const output = new Uint8Array(size);
    let cursor = 0;
    for (const { kind, expanded, source } of blocks) {
        const block = output.subarray(cursor, cursor + expanded);
        if (kind === 3 && source.length === expanded) block.set(source);
        else if (kind === 4) expandBlock(source, block);
        else throw new Error("Unsupported Revolution bitmap compression");
        cursor += expanded;
    }
    return output;
}
