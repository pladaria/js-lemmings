import { COLLISION_CELL_HEIGHT, COLLISION_CELL_WIDTH } from "../collision.mjs";

const word = (value) => (value << 16) >> 16;
const unsignedWord = (value) => value & 65535;

/** Overlay 2:bd97. The original boundary gate checks the origin's right edge. */
export function probeCreatureColumn(creature, map, columnOffset, rowOffset, rows, mask) {
    const origin = creature.origin;
    const x = word(origin.x + columnOffset * COLLISION_CELL_WIDTH);
    let y = word(origin.y + rowOffset * COLLISION_CELL_HEIGHT);
    if (x < 0 || origin.x > map.width * COLLISION_CELL_WIDTH)
        return { clear: false, outside: false };
    if (origin.y > map.height * COLLISION_CELL_HEIGHT) return { clear: true, outside: true };
    if (y < 0) return { clear: false, outside: false };
    const count = (rows << 24) >> 24;
    for (let i = 0; i < count; i++, y = unsignedWord(y + COLLISION_CELL_HEIGHT))
        if (unsignedWord(y) < map.height * COLLISION_CELL_HEIGHT && map.at(x, y) & mask)
            return { clear: false, outside: false };
    return { clear: true, outside: false };
}

/** Overlay 2:beb0 samples pixels two apart; its count includes the zero-th sample. */
export function probeCreatureRow(creature, map, dx, dy, count, mask) {
    const origin = creature.origin;
    let x = word(origin.x + dx);
    const y = word(origin.y + dy);
    if (
        x < 0 ||
        origin.x > map.width * COLLISION_CELL_WIDTH ||
        y < 0 ||
        origin.y > map.height * COLLISION_CELL_HEIGHT
    )
        return { clear: false, outside: true };
    for (let remaining = count & 255; remaining <= 127; remaining = (remaining - 1) & 255) {
        if (map.at(x, y) & mask) return { clear: false, outside: false };
        x = word(x + 2);
    }
    return { clear: true, outside: false };
}

/** Overlay 2:bce9 returns a remaining depth, clamped to the supplied minimum. */
export function creatureSupportDepth(creature, map, columnOffset, rowOffset, rows, minimum, mask) {
    const origin = creature.origin;
    const x = word(origin.x + columnOffset * COLLISION_CELL_WIDTH);
    let y = word(origin.y + rowOffset * COLLISION_CELL_HEIGHT);
    if (
        x < 0 ||
        x > map.width * COLLISION_CELL_WIDTH ||
        y < 0 ||
        y >= map.height * COLLISION_CELL_HEIGHT
    )
        return rows;
    const count = unsignedWord(rows - minimum);
    for (let i = 0; i < count; i++, y = unsignedWord(y + COLLISION_CELL_HEIGHT))
        if (y < map.height * COLLISION_CELL_HEIGHT && map.at(x, y) & mask) return word(rows - i);
    return minimum;
}

/** Overlay 2:be61. Unlike column/row scans, this predicate has no horizontal origin gate. */
export function creatureCellMatches(creature, map, columnOffset, rowOffset, mask) {
    const x = word(creature.origin.x + columnOffset * COLLISION_CELL_WIDTH);
    const y = unsignedWord(creature.origin.y + rowOffset * COLLISION_CELL_HEIGHT);
    return y < map.height * COLLISION_CELL_HEIGHT && Boolean(map.at(x, y) & mask);
}
