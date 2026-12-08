import { BinaryReader } from "./binary.mjs";
import { decodeResource } from "./compression.mjs";

/** Tribes FORM chunks follow LOAD:0653, which advances by the exact chunk length. */
export function readForm(bytes) {
    const input = new BinaryReader(decodeResource(bytes));
    if (input.text(4) !== "FORM") throw new Error("Expected a Tribes FORM resource");
    const length = input.be32();
    if (length < 4 || length !== input.end - 8) throw new RangeError("Invalid FORM length");
    const type = input.text(4);
    const chunks = [];
    while (input.position < input.end) {
        const id = input.text(4);
        const size = input.be32();
        chunks.push({ id, bytes: input.take(size) });
    }
    return { type, chunks };
}

export function findChunk(form, id) {
    const chunk = form.chunks.find((item) => item.id === id);
    if (!chunk) throw new Error(`Missing ${id} chunk in ${form.type}`);
    return chunk.bytes;
}
