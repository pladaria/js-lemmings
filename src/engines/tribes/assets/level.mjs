import { CellAttributes, TERRAIN_BLOCK_INDEX_MASK } from "../map-flags.mjs";
import { BinaryReader } from "./binary.mjs";
import { findChunk } from "./iff.mjs";

/** L2:13df level header, 13b6 map header and 15c9 object placements. */
export function readTribesLevel(form, mapSizes) {
    if (form.type !== "L2LV") throw new Error(`Unknown Tribes level type ${form.type}`);
    const header = new BinaryReader(findChunk(form, "L2LH"));
    const name = header.text(24).trimEnd();
    const skills = Array.from({ length: 8 }, () => header.u16());
    const skillCounts = Array.from({ length: 8 }, () => header.u8());
    const minutes = header.u16();
    const seconds = header.u8();
    header.u8();
    header.u16(); // Style is subsequently supplied by L2MH, as in the original loader.
    const camera = { x: header.i16(), y: header.i16() };
    const bounds = {
        left: header.i16(),
        top: header.i16(),
        right: header.i16(),
        bottom: header.i16(),
    };
    const allowedLoss = header.u16();
    const releaseDelay = 21 - header.u16();
    const mapHeader = new BinaryReader(findChunk(form, "L2MH"));
    const style = mapHeader.u16();
    const mapSize = mapHeader.u16();
    const dimensions = mapSizes[mapSize];
    if (!dimensions || style >= 12) throw new RangeError("Invalid Tribes map header");
    const mapInput = new BinaryReader(findChunk(form, "L2MP"));
    const cells = [];
    while (mapInput.position < mapInput.end) {
        const flags = (mapInput.u8() << 8) | mapInput.u8();
        const block = (mapInput.u8() << 8) | mapInput.u8();
        cells.push({
            flags,
            block: block & TERRAIN_BLOCK_INDEX_MASK,
            attributes: block & CellAttributes.MASK,
        });
    }
    const objectInput = new BinaryReader(findChunk(form, "L2BO"));
    const objects = [];
    while (objectInput.position < objectInput.end) {
        const type = objectInput.i16();
        const x = objectInput.i16();
        const y = objectInput.i16();
        const repeatX = objectInput.u16();
        const repeatY = objectInput.u16();
        if (type !== -1) objects.push({ type, x, y, repeatX, repeatY });
    }
    if (skills.some((id) => id > 51) || releaseDelay < 1 || releaseDelay > 21)
        throw new RangeError("Invalid Tribes skill or release header");
    return {
        name,
        skills,
        skillCounts,
        timeSeconds: minutes * 60 + seconds,
        camera,
        bounds,
        allowedLoss,
        releaseDelay,
        style,
        mapSize,
        dimensions,
        cells,
        objects,
    };
}
