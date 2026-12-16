import { Reader } from "./reader.mjs";
import { unpackBitmap } from "./bitmap.mjs";
import { readAnimations } from "./sprites.mjs";

const decoder = new TextDecoder("windows-1252");

// The map uses node numbers, LEVELMAP.DAT includes blank slots, and saves count
// only playable levels. In particular, node 11 belongs to the fifth group.
function readCampaign(graph, links, levels) {
    const indices = new Map(levels.map(({ slot }, index) => [slot, index]));
    return Array.from({ length: 102 }, () => {
        const x = graph.word(),
            y = graph.word();
        const next = [graph.word(), graph.word()].filter((n) => n !== 0x8000);
        graph.position += 12;
        const index = indices.get(links.word() * 25 + links.word());
        const required = links.word() === 1;
        links.word(); // Original LTX title index. JSON titles use the level ID.
        if (index === undefined || next.some((n) => n >= 102))
            throw new Error("Invalid Revolution map");
        return { x, y, next, index, required };
    });
}

// 0049b61f opens three roots and the two outgoing links of each cleared node.
export function campaignStates(nodes, best) {
    const states = nodes.map((_, i) => (i < 3 ? "available" : "locked"));
    nodes.forEach(({ index, next }, i) => {
        if (!best[index]) return;
        states[i] = "cleared";
        for (const n of next) if (states[n] === "locked") states[n] = "available";
    });
    return states;
}

function readBitmap(reader, name) {
    const bmp = unpackBitmap(reader.block());
    const header = new DataView(bmp.buffer, bmp.byteOffset, bmp.length);
    const start = header.getUint32(10, true);
    const width = header.getUint32(18, true),
        height = header.getUint32(22, true);
    const bits = header.getUint16(28, true);
    const stride = Math.ceil((width * bits) / 32) * 4;
    if (![4, 8, 24].includes(bits) || start + stride * height > bmp.length)
        throw new Error("Invalid interface bitmap " + name);
    // 0049ab9e reads palette indices directly. The first one is the background key.
    if (name === "LEVEL MASK") {
        if (width !== 640 || height !== 480 || bits !== 8) throw new Error("Invalid level mask");
        const mask = bmp.subarray(start);
        return (x, y) => {
            if (x < 0 || x >= width || y < 0 || y >= height) return -1;
            const index = mask[(height - 1 - Math.floor(y)) * stride + Math.floor(x)];
            return index === mask[0] ? -1 : index;
        };
    }
    const alpha = name.startsWith("^") ? reader.block() : null;
    // 004741fd and 00472db9 select the color key from the texture's filename.
    const prefix = name.slice(name.lastIndexOf("/") + 1)[0];
    const blackKey = prefix === "_" || prefix === "~" || name === "LEVEL SELECT OBJECTS";
    const pixels = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
        const row = start + (height - y - 1) * stride;
        for (let x = 0; x < width; x++) {
            const offset =
                bits === 24
                    ? row + x * 3
                    : 54 + 4 * ((bmp[row + (x >> 1)] >> (x % 2 ? 0 : 4)) & 15);
            const i = y * width + x;
            const b = bmp[offset],
                g = bmp[offset + 1],
                r = bmp[offset + 2];
            if (blackKey && !(r | g | b)) continue;
            if (prefix === "$" && r === 64 && g === 64 && b === 64) continue;
            pixels[4 * i] = r;
            pixels[4 * i + 1] = g;
            pixels[4 * i + 2] = b;
            pixels[4 * i + 3] = alpha?.[i] ?? 255;
        }
    }
    return { width, height, pixels };
}

export function readInterface(bytes, levels) {
    const reader = new Reader(bytes);
    const metrics = new Reader(reader.block());
    const lineHeight = metrics.word();
    const glyphs = Array.from({ length: 224 }, (_, i) => {
        const [x, y, width] = metrics.bytes.subarray(4 + i * 3, 7 + i * 3);
        return { x, y, width, height: lineHeight };
    });
    const poses = new Reader(reader.block());
    const icons = Array.from({ length: 10 }, () => ({
        frame: poses.word(),
        length: poses.word(),
        x: poses.word(),
        y: poses.word(),
        view: poses.word(),
    }));
    const nodes = readCampaign(new Reader(reader.block()), new Reader(reader.block()), levels);
    const frames = new Reader(reader.block());
    const markers = Array.from({ length: 7 }, () => ({
        x: frames.word(),
        y: frames.word(),
        width: frames.word(),
        height: frames.word(),
        cx: frames.word(),
        cy: frames.word(),
    }));
    // Earlier bundles put five 232-entry LTX tables before the icon sprites.
    if (reader.data.getUint32(reader.position + 4, true) === 232) {
        for (let i = 0; i < 5; i++) reader.block();
    }
    const clips = {
        ...readAnimations(reader.block(), 1),
        ...readAnimations(reader.block(), 2),
        ...readAnimations(reader.block(), 1),
    };
    const images = new Map();
    let nodeAt;
    while (reader.position < bytes.length) {
        const name = decoder.decode(reader.block());
        const image = readBitmap(reader, name);
        if (name === "LEVEL MASK") nodeAt = image;
        else images.set(name, image);
    }
    return { lineHeight, glyphs, icons, nodes, markers, clips, images, nodeAt };
}
