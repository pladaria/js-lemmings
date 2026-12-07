import { readArchive } from "./archive.mjs";

export function parseLevel(bytes) {
    if (bytes.length !== 2048) throw new Error("Expected a 2048-byte level");
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
        word = (p) => v.getUint16(p);
    const objects = [];
    for (let p = 32; p < 288; p += 8)
        if (word(p) !== 0)
            objects.push({
                slot: (p - 32) / 8,
                x: word(p),
                y: v.getInt16(p + 2),
                id: word(p + 4),
                flags: word(p + 6),
            });
    const terrain = [];
    for (let p = 288; p < 1888; p += 4) {
        const x = word(p),
            y = word(p + 2);
        if (x === 65535) break;
        terrain.push({ x: x & 8191, y: (v.getInt16(p + 2) >> 7) - 4, id: y & 63, flags: x >>> 13 });
    }
    const steel = [];
    for (let p = 1888; p < 2016; p += 4)
        if (bytes[p] || bytes[p + 1] || bytes[p + 2] || bytes[p + 3])
            steel.push({
                x: bytes[p] * 8 + (bytes[p + 1] >>> 7) * 4,
                y: (bytes[p + 1] & 127) * 4,
                width: ((bytes[p + 2] >>> 4) + 1) * 4,
                height: ((bytes[p + 2] & 15) + 1) * 4,
            });
    return {
        bytes,
        steel,
        rate: word(0),
        total: word(2),
        required: word(4),
        minutes: word(6),
        skills: Array.from({ length: 8 }, (_, i) => word(8 + i * 2)),
        startX: word(24) + 16,
        style: word(26),
        special: word(28),
        superLemming: word(30) === 0xffff,
        objects,
        terrain,
        name: new TextDecoder("ascii").decode(bytes.subarray(2016, 2048)).trim(),
    };
}
export async function loadLevel(repository, index) {
    repository.campaign.checkLevel(index);
    const definition = repository.definition;
    const sequential = definition.levels.layout === "sequential";
    const entry = definition.tables.levelOrder ? definition.tables.levelOrder[index] - 1 : index,
        file = entry >>> (sequential ? 3 : 4),
        section = sequential ? entry & 7 : (entry >>> 1) & 7;
    const blocks = readArchive(await repository.read(definition.levels.filename(file)));
    const bytes = blocks[section].data.slice();
    if (!sequential && entry & 1) {
        const odd = await repository.read(definition.levels.alternateHeaders),
            offset = (entry >>> 1) * 56;
        bytes.set(odd.subarray(offset, offset + 24));
        bytes.set(odd.subarray(offset + 24, offset + 56), 2016);
    }
    return {
        ...parseLevel(bytes),
        index,
        ...repository.campaign.levelInfo(index),
    };
}
