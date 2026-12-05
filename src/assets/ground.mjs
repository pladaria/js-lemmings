import { decodePlanar } from "../graphics/planar.mjs";
import tables from "./tables.generated.mjs";

const OBJECT_COUNT = 16;
const OBJECT_RECORD_SIZE = 28;
const TERRAIN_COUNT = 64;
const TERRAIN_RECORD_SIZE = 8;
const TERRAIN_TABLE = OBJECT_COUNT * OBJECT_RECORD_SIZE;
const PALETTE_TABLE = TERRAIN_TABLE + TERRAIN_COUNT * TERRAIN_RECORD_SIZE;

function paletteAt(bytes, offset) {
    // The original VGA DAC stores six bits per component.
    const scale = (value) => Math.round((value * 255) / 63);
    return Array.from({ length: 8 }, (_, i) => {
        const pos = offset + i * 3;
        return Array.from(bytes.subarray(pos, pos + 3), scale);
    });
}

export function readGround(bytes) {
    if (bytes.byteLength !== 1056) throw new Error("Unexpected GROUND table size");
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const word = (offset) => view.getUint16(offset, true);
    const terrain = [];
    const objects = [];
    for (let id = 0; id < TERRAIN_COUNT; id++) {
        const p = TERRAIN_TABLE + id * TERRAIN_RECORD_SIZE;
        const width = bytes[p],
            height = bytes[p + 1];
        if (width && height)
            terrain.push({ id, width, height, offset: word(p + 2), maskOffset: word(p + 4) });
    }
    for (let id = 0; id < OBJECT_COUNT; id++) {
        const p = id * OBJECT_RECORD_SIZE;
        const width = bytes[p + 4],
            height = bytes[p + 5];
        const frameCount = bytes[p + 3];
        if (width && height && frameCount)
            objects.push({
                id,
                width,
                height,
                frameCount,
                animationFlags: word(p),
                initialFrame: bytes[p + 2],
                trigger: {
                    x: word(p + 14) * 4,
                    y: (word(p + 16) - 1) * 4,
                    width: bytes[p + 18] * 4,
                    height: bytes[p + 19] * 4,
                    type: bytes[p + 20],
                },
                frameSize: word(p + 6),
                maskOffset: word(p + 8),
                offset: word(p + 21),
                soundId: bytes[p + 27],
            });
    }
    const custom = paletteAt(bytes, PALETTE_TABLE + 24);
    // The game fades toward its fixed bank at DS:25b8, not GROUND's preview bank.
    const standard = tables.gamePalette.map((color) =>
        color.map((component) => Math.round((component * 255) / 63)),
    );
    // The VGA driver copies terrain color 0 into sprite color 7 (0000:5377).
    standard[7] = custom[0];
    return { terrain, objects, palette: [...standard, ...custom], terrainPalette: custom };
}

export class GraphicsSet {
    constructor(metadata, sections) {
        if (sections.length !== 2) throw new Error("Expected two graphics sections");
        this.metadata = metadata;
        this.sections = sections;
        this.terrain = metadata.terrain.map((record) => ({
            ...record,
            bitmap: decodePlanar(sections[0].data, {
                ...record,
                planes: 3,
                palette: metadata.terrainPalette,
            }),
        }));
        this.objects = metadata.objects.map((record) => ({
            ...record,
            frames: Array.from({ length: record.frameCount }, (_, frame) => {
                const offset = record.offset + frame * record.frameSize;
                return decodePlanar(sections[1].data, {
                    width: record.width,
                    height: record.height,
                    offset,
                    maskOffset: offset + record.maskOffset,
                    planes: 4,
                    palette: metadata.palette,
                });
            }),
        }));
    }
    withPalette(palette) {
        return new GraphicsSet(
            { ...this.metadata, palette, terrainPalette: palette.slice(8) },
            this.sections,
        );
    }
}
