import { Reader } from "./reader.mjs";

// Material records (0046b325) select the Direct3D blend state in 00414d60.
export const Blend = Object.freeze({ OPAQUE: 0, ALPHA: 1, ADDITIVE: 2, ALPHA_ADDITIVE: 3 });
export const MODEL_VERTEX_SIZE = 9; // XYZ, UV, RGBA

const decoder = new TextDecoder();
const name = (reader) => decoder.decode(reader.block());
const values = (reader, count) => Array.from({ length: count }, () => reader.double());

// Object 09 stores each mesh in local space, with a 3x3 basis and a translation.
// PolyList 09 shares positions, but each face corner has its own UV and tint.
function readMesh(reader) {
    const positions = Array.from({ length: reader.word() }, () => values(reader, 3));
    const normals = reader.word();
    reader.position += normals * 24;
    const materials = Array.from({ length: reader.word() }, () => {
        const path = name(reader).replaceAll("\\", "/").toLowerCase();
        return { texture: path, blend: reader.word() };
    });
    const batches = [];
    const count = reader.word();
    for (let i = 0; i < count; i++) {
        reader.word();
        if (name(reader) !== "PolyList 09") throw new Error("Unsupported Revolution polygon list");
        const format = reader.word(),
            faces = reader.word(),
            material = materials[reader.word()];
        if (!material || ![4, 5, 6, 7].includes(format))
            throw new Error("Unsupported Revolution material");
        const data = [];
        const corners = format & 2 ? 4 : 3;
        for (let face = 0; face < faces; face++) {
            reader.word(); // Face normal index.
            let color = format & 1 ? null : values(reader, 4);
            const vertices = [];
            for (let j = 0; j < corners; j++) {
                const point = positions[reader.word()];
                const u = reader.double(),
                    v = reader.double();
                if (format & 1) color = values(reader, 4);
                vertices.push([...point, u, 1 - v, ...color.map((channel) => channel / 255)]);
            }
            data.push(...vertices[0], ...vertices[1], ...vertices[2]);
            if (corners === 4) data.push(...vertices[0], ...vertices[2], ...vertices[3]);
        }
        batches.push({ ...material, data: new Float32Array(data) });
    }
    const transform = values(reader, 12);
    return { transform, batches };
}

function readNode(reader, nodes, parent = -1) {
    const type = reader.word();
    let mesh;
    if (type === 1) mesh = readMesh(reader);
    else if (type === 2) {
        // A sprite child has a size and material instead of a polygon list.
        const [width, height] = values(reader, 3);
        reader.position += 2;
        let texture = name(reader).replaceAll("\\", "/").toLowerCase();
        if (texture) reader.position += 32;
        else {
            // Animated billboards refer to a sprite clip instead of a static bitmap.
            reader.position += 12;
            texture = name(reader).toLowerCase();
        }
        const blend = reader.word();
        const transform = values(reader, 12);
        const data = [];
        for (const [x, y] of [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, -1],
            [1, 1],
            [-1, 1],
        ]) {
            data.push(x * width, y * height, 0, (x + 1) / 2, (y + 1) / 2, 1, 1, 1, 1);
        }
        mesh = {
            transform,
            billboard: true,
            batches: [{ texture, blend, data: new Float32Array(data) }],
        };
    } else throw new Error("Unsupported Revolution model node");
    const index = nodes.length;
    const label = name(reader);
    reader.double(); // Bounding radius for near-plane clipping.
    const sortBias = reader.double();
    nodes.push({ label, mesh, parent, sortBias });
    const children = reader.word();
    for (let i = 0; i < children; i++) readNode(reader, nodes, index);
}

export function readModel(bytes, offset) {
    const reader = new Reader(bytes);
    reader.position = offset;
    const path = name(reader);
    reader.position += 24;
    return readObject(reader, path);
}

// Each LVL stores the opaque scenery and its transparent overlay as two
// Object 09 groups, without the A3D path used by individual game objects.
export function readScenery(bytes, start) {
    const reader = new Reader(bytes);
    reader.position = start;
    const solid = readObject(reader, "background");
    if (solid.clips.length) {
        const indices = reader.word();
        reader.position += indices * 4;
    }
    reader.position++;
    const overlay = readObject(reader, "overlay");
    return [solid, overlay];
}

function readObject(reader, path) {
    if (name(reader) !== "Object 09") throw new Error("Invalid Revolution object " + path);
    const nodes = [];
    let transform;
    if (reader.word() === 1) {
        // Some indicator lights are a single polygon mesh without a group node.
        reader.position -= 4;
        readNode(reader, nodes);
        transform = nodes[0].mesh.transform;
        nodes[0].mesh.transform = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
    } else {
        transform = values(reader, 12);
        name(reader);
        reader.position += 16;
        const children = reader.word();
        for (let i = 0; i < children; i++) readNode(reader, nodes);
    }
    reader.position += 2;
    const animations = reader.word();
    const clips = [];
    for (let clip = 0; clip < animations; clip++) {
        const duration = reader.double();

        const tracks = reader.word();
        for (let i = 0; i < tracks; i++) {
            const node = nodes[reader.word() - 1];
            const keys = reader.word();
            if (!node?.mesh || keys > 10000) throw new RangeError("Invalid Revolution track");
            const track = Array.from({ length: keys }, () => {
                const time = reader.double(),
                    scale = values(reader, 3),
                    position = values(reader, 3);
                const rotation = values(reader, 4);
                reader.position++;
                if (time > duration + 1e-5) throw new RangeError("Invalid Revolution key time");
                return { time, scale, position, rotation };
            });
            (node.tracks ??= [])[clip] = track;
        }
        // Material keys contain a time and four channels followed by their mesh references.
        const materials = Array.from({ length: reader.word() }, () => {
            const id = reader.word();
            const keys = Array.from({ length: reader.word() }, () => ({
                time: reader.double(),
                channels: values(reader, 4),
            }));
            const type = reader.word();
            const references = Array.from({ length: reader.word() }, () => reader.word());
            const end = reader.word();
            return { id, keys, type, references, end };
        });
        const rotations = Array.from({ length: reader.word() }, () => ({
            node: reader.word() - 1,
            axis: reader.word(),
            turnsPerSecond: reader.double(),
        }));
        clips.push({ name: name(reader), duration, rotations, materials });
        if (clip + 1 < animations) reader.word();
    }
    return {
        path,
        transform,
        duration: clips[0]?.duration ?? 0,
        clips,
        end: reader.position,
        parts: nodes,
    };
}
