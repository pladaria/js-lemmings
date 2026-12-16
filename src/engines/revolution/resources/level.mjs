import { Reader } from "./reader.mjs";
import { readModel, readScenery } from "./model.mjs";
import { unpackBitmap } from "./bitmap.mjs";

const decoder = new TextDecoder("windows-1252");
export const COLUMNS = 256;
export const ROWS = 96;
export const SECTORS = 32;
export const TILE_SIZE = 128;
export const ATLAS_WIDTH = 8 * TILE_SIZE;
export const ATLAS_HEIGHT = 3 * TILE_SIZE;

// 0045f2a0 traverses five groups of 25 entries. BLANK marks unused menu slots.
export function readLevelMap(bytes) {
    const reader = new Reader(bytes);
    const levels = [];
    for (let i = 0; i < 125; i++) {
        const id = decoder.decode(reader.block()).toLowerCase();
        const title = decoder.decode(reader.block());
        const seconds = reader.word(),
            required = reader.word(),
            total = reader.word();
        if (id === "blank") continue;
        if (!/^[a-z0-9_]+$/.test(id)) throw new Error("Invalid Revolution level name");
        levels.push({ id, title, seconds, required, total, slot: i });
    }
    return levels;
}

// Read the two world sections independently of the variable-length model and script records.
export function readWorld(bytes, id) {
    const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const word = (offset) => data.getUint32(offset, true);
    const name = "levels\\" + id.toLowerCase();
    const prefix = decoder.decode(bytes.subarray(0, 65536)).toLowerCase();
    const marker = prefix.indexOf(name);
    const start = marker + name.length;
    const rings = ROWS / 16 + 1;
    if (
        marker < 4 ||
        word(marker - 4) !== name.length ||
        word(start) !== ROWS + 16 ||
        word(start + 12) !== rings
    )
        throw new Error("Invalid Revolution cylinder header: " + id);
    // Each sector contains two XYZ triples (inner and outer) in double precision.
    const vertices = new Float64Array(rings * SECTORS * 2 * 3);
    for (let i = 0; i < vertices.length; i++) {
        vertices[i] = data.getFloat64(start + 16 + i * 8, true);
        if (!Number.isFinite(vertices[i])) throw new Error("Invalid cylinder coordinate");
    }
    // The full-resolution flags are immediately followed by a half-size array.
    // Require a unique pair of counts before treating any LVL bytes as terrain.
    const count = COLUMNS * ROWS;
    let offset = -1;
    for (let i = start + 16 + vertices.byteLength; i + 8 + count * 4 <= bytes.length; i++) {
        if (
            bytes[i + 1] !== count >> 8 ||
            word(i) !== count ||
            word(i + 4 + count * 4) !== count / 2
        )
            continue;
        if (offset !== -1) throw new Error("Ambiguous Revolution terrain");
        offset = i + 4;
    }
    if (offset === -1) throw new Error("Missing Revolution terrain");
    const cells = new Uint32Array(count);
    for (let i = 0; i < count; i++) cells[i] = word(offset + 4 * i);
    // 00439fb3 reads a light index per pair of columns and 256 RGB triples.
    const lightStart = offset + cells.byteLength + 4;
    const lightIndices = new Uint8Array(bytes.subarray(lightStart, lightStart + count / 2));
    const colors = Array.from({ length: 256 }, (_, i) =>
        Array.from(
            { length: 3 },
            (_, c) => data.getFloat64(lightStart + count / 2 + (3 * i + c) * 8, true) / 255,
        ),
    );
    return { vertices, cells, lighting: { lightIndices, colors } };
}

function readAtlas(reader) {
    const pixels = new Uint8Array(ATLAS_WIDTH * ATLAS_HEIGHT * 3);
    for (let tile = 0; tile < 24; tile++) {
        const bmp = unpackBitmap(reader.block());
        const header = new DataView(bmp.buffer, bmp.byteOffset, bmp.byteLength);
        const start = header.getUint32(10, true);
        if (
            header.getUint16(0, true) !== 0x4d42 ||
            header.getUint32(18, true) !== TILE_SIZE ||
            header.getUint32(22, true) !== TILE_SIZE ||
            header.getUint16(28, true) !== 24 ||
            header.getUint32(30, true) !== 0 ||
            start + TILE_SIZE * TILE_SIZE * 3 > bmp.length
        )
            throw new Error("Invalid Revolution terrain tile");
        // Preserve the BMP's bottom-up row order for WebGL and convert BGR to RGB.
        const x = (tile % 8) * TILE_SIZE,
            y = (2 - Math.floor(tile / 8)) * TILE_SIZE;
        let src = start;
        for (let row = 0; row < TILE_SIZE; row++) {
            let dst = ((y + row) * ATLAS_WIDTH + x) * 3;
            for (let col = 0; col < TILE_SIZE; col++, src += 3) {
                pixels[dst++] = bmp[src + 2];
                pixels[dst++] = bmp[src + 1];
                pixels[dst++] = bmp[src];
            }
        }
    }
    return pixels;
}

// The last animation table before the entrance records is followed by paths
// (004524a2) and the actors already in the level when the clock starts.
function readInitialState(reader, text) {
    const marker = text.lastIndexOf("myanim", text.indexOf("Entrance"));
    if (marker < 0) throw new Error("Missing Revolution animation table");
    reader.position = marker + 6;
    const indices = reader.word();
    reader.position += indices * 4 + 4;
    const paths = Array.from({ length: reader.word() }, () => {
        const loop = Boolean(reader.bytes[reader.position++]);
        const points = Array.from({ length: reader.word() }, () => ({
            duration: reader.double(),
            direction: reader.word(),
            x: reader.double(),
            y: reader.double(),
            vx: reader.double(),
            vy: reader.double(),
        }));
        const junctions = Array.from({ length: reader.word() }, () => reader.word());
        const name = decoder.decode(reader.block());
        return { loop, points, junctions, name };
    });
    // The retail campaign has no electrical paths or pre-placed friendly actors.
    if (reader.word() || reader.word()) throw new Error("Unknown Revolution actor table");
    const enemies = Array.from({ length: reader.word() }, () => {
        const { position: p, data } = reader;
        reader.position += 111;
        return {
            x: data.getFloat64(p, true),
            y: data.getFloat64(p + 8, true),
            direction: data.getInt32(p + 44, true),
            gravity: data.getInt32(p + 48, true),
            climber: Boolean(data.getUint8(p + 53)),
            floater: Boolean(data.getUint8(p + 54)),
            species: data.getUint32(p + 56, true),
        };
    });
    const schools = Array.from({ length: reader.word() }, (_, i) => readSchool(reader, i));
    return { paths, enemies, schools };
}

// 00466250 stores a whole school followed by one drawable per fish. The
// inactive transforms are uninitialized, so only read their capacity.
function readSchool(reader, school) {
    reader.position += 47;
    if (reader.word() !== 2)
        throw new Error("Unknown Revolution ambient object " + reader.position);
    const vector = () => [reader.double(), reader.double(), reader.double()];
    const low = vector(),
        high = vector();
    reader.double();
    if (reader.word()) throw new Error("Unexpected active fish");
    const count = reader.word();
    reader.position += 80 * count;
    const clustered = reader.word() === 1;
    reader.word();
    const path = decoder.decode(reader.block());
    reader.block();
    if (path !== "fish.a3d" || reader.word() !== count)
        throw new Error("Invalid Revolution school " + path);
    const models = Array.from({ length: count }, (_, index) => {
        if (reader.word() !== 0) throw new Error("Invalid fish model");
        const model = readModel(reader.bytes, reader.position);
        model.school = school;
        model.fish = index;
        reader.position = model.end + 1;
        return model;
    });
    return { low, high, clustered, models };
}

function readRoller(reader, paths) {
    reader.position += 2;
    const edge = {
        left: reader.double(),
        bottom: reader.double(),
        right: reader.double(),
        top: reader.double(),
    };
    const routes = [paths[reader.word()], paths[reader.word()]];
    const route = reader.word(),
        segment = reader.word();
    const time = reader.double(),
        speed = reader.double();
    const reverse = Boolean(reader.bytes[reader.position++]);
    const point = routes[route].points[segment];
    const x = point.x + point.vx * time,
        y = point.y + point.vy * time;
    return { routes, route, requested: route, segment, time, speed, reverse, edge, x, y };
}

function bounds(reader) {
    const [left, bottom, inner, right, top, outer] = Array.from({ length: 6 }, () =>
        reader.double(),
    );
    return { left, right, bottom, top, inner, outer };
}

// 00425e30 reads the species after the named trigger box.
function readHatch(reader, model) {
    reader.position += 5;
    reader.block();
    reader.position += 56;
    const species = reader.word();
    const { position: p, data } = reader;
    reader.position += 23;
    return {
        species,
        openingDuration: data.getUint8(p + 18) ? 0 : model.duration,
        count: data.getUint16(p, true),
        x: data.getInt16(p + 2, true),
        y: data.getInt16(p + 4, true),
        rate: data.getUint32(p + 6, true),
        minRate: data.getUint32(p + 10, true),
        maxRate: data.getUint32(p + 14, true),
        position: model.position,
        direction: data.getInt16(p + 19, true),
        alternate: Boolean(data.getUint8(p + 21)),
        gravity: data.getUint8(p + 22) ? -1 : 1,
    };
}

// The level footer has a variable number of indices after the nine stock values.
function readInventory(reader) {
    for (let n = 1; n <= 10; n++) {
        reader.position = reader.bytes.length - 27 - n * 4;
        if (reader.word() === 1 && reader.word() === 8 && reader.word() === n) {
            reader.position -= 48;
            return Array.from({ length: 8 }, () => reader.word());
        }
    }
    throw new Error("Missing Revolution inventory");
}

// Commands 4 and 5 invoke the target's enable and disable methods (00433b0e).
function readLinks(reader) {
    return Array.from({ length: reader.word() }, () => {
        const id = reader.word(),
            command = reader.word();
        const value = reader.word();
        reader.word();
        if (command === 0) return { id, route: value };
        if (command !== 4 && command !== 5) throw new Error("Unsupported switch command");
        return { id, enable: command === 4 };
    });
}

// The two directional FX models are embedded between the trigger and its link.
function readPortal(reader, model, models) {
    reader.position += 5;
    const box = bounds(reader);
    reader.position += 8;
    for (const side of [-1, 1]) {
        reader.position += 4;
        const beam = readModel(reader.bytes, reader.position);
        if (beam.path !== "teleport_fx.a3d") throw new Error("Missing teleporter beam");
        beam.portal = model.id;
        beam.side = side;
        // 00434aef turns the left beam half a revolution around the upright axis.
        beam.transform = model.transform.map((value, i) =>
            side < 0 && (i < 3 || (i >= 6 && i < 9)) ? -value : value,
        );
        models.push(beam);
        reader.position = beam.end + 5;
        reader.block();
    }
    const destination = reader.word();
    const delay = reader.double();
    const x = reader.double(),
        y = reader.double();
    const depth = reader.double();
    const entry = decoder.decode(reader.block());
    const exit = decoder.decode(reader.block());
    const entrySound = decoder.decode(reader.block()).toLowerCase();
    const exitSound = decoder.decode(reader.block()).toLowerCase();
    return {
        ...box,
        id: model.id,
        destination,
        delay,
        x,
        y,
        depth,
        entry,
        exit,
        entrySound,
        exitSound,
    };
}

function readSwitch(reader, model) {
    const sensor = model.path === "PlaceHolder.a3d";
    reader.position += sensor ? 1 : 5;
    const trigger = {
        ...bounds(reader),
        id: model.id,
        enabled: model.enabled,
        position: model.position,
    };
    reader.position += 18;
    const state = reader.word() | 0;
    if (sensor)
        return {
            ...trigger,
            pressed: state === 1,
            links: readLinks(reader),
            releaseLinks: readLinks(reader),
        };
    if (model.path === "anti_grav.a3d") return { ...trigger, gravity: state };
    if (model.path === "speedup_two_way.a3d") {
        reader.word();
        if ((reader.word() | 0) !== -2 || reader.word() !== 6 || reader.word() !== 1)
            throw new Error("Unknown speed gate command");
        return trigger;
    }
    if (model.path === "pressure_pad.a3d")
        return { ...trigger, pressed: state === 1, links: readLinks(reader) };
    return {
        ...trigger,
        direction: state,
        duration: model.duration,
        leftLinks: readLinks(reader),
        rightLinks: readLinks(reader),
    };
}

// Traps store paired lists of offsets relative to their trigger origin.
// 00430c7c tests each pair, including both endpoints.
function readTrap(reader, model, paths) {
    reader.position += 5;
    const { left, bottom, inner } = bounds(reader);
    const offsets = () =>
        Array.from({ length: reader.word() }, () => {
            const x = reader.double(),
                y = reader.double();
            const depth = reader.double();
            return [left + x, bottom + y, inner + depth];
        });
    const low = offsets(),
        high = offsets();
    if (low.length !== high.length) throw new Error("Incomplete trap bounds");
    const boxes = low.map(([left, bottom, inner], index) => ({
        left,
        bottom,
        right: high[index][0],
        top: high[index][1],
        inner,
        outer: high[index][2],
    }));
    reader.position += 9;
    const effect = reader.word();
    const group = Boolean(reader.bytes[reader.position++]);
    reader.position++;
    const idle = decoder.decode(reader.block()),
        attack = decoder.decode(reader.block());
    const idleSound = decoder.decode(reader.block()).toLowerCase();
    const attackSound = decoder.decode(reader.block()).toLowerCase();
    const idleClip = model.clips.findIndex((clip) => clip.name === idle);
    const attackClip = model.clips.findIndex((clip) => clip.name === attack);
    return {
        id: model.id,
        enabled: model.enabled,
        boxes,
        motion: model.dynamic ? readRoller(reader, paths) : null,
        origin: { left, bottom },
        position: model.position,
        group,
        // 004331b0 installs action 21 only for the listed trap types.
        shatters: [5, 6, 7, 8, 13, 14].includes(effect),
        idleClip,
        attackClip,
        idleSound,
        attackSound,
        duration: model.clips[attackClip]?.duration ?? 0,
    };
}

// The Fluid trigger precedes a second mesh and an optional supply pipe.
// 0042ac8c restores the actual depth from the open/closed state.
function readWater(reader, text) {
    const sections = [];
    for (const match of text.matchAll(/\x05\x00\x00\x00Fluid/g)) {
        const start = match.index + 4;
        reader.position = start + 28;
        const box = bounds(reader);
        reader.position = text.indexOf("Object 09", start) + 9;
        if (reader.word() !== 1 || reader.word() !== 8)
            throw new Error("Invalid fluid reflection mesh");
        const reflection = Array.from({ length: 8 }, () => [
            reader.double(),
            reader.double(),
            reader.double(),
        ]);
        const object = text.lastIndexOf("Object 09", start);
        const id = reader.data.getUint16(object - 41, true);
        const drowning = text.indexOf("\x05\x00\x00\x00drown", reader.position);
        if (drowning < 0) throw new Error("Missing water section");
        reader.position = drowning - 64;
        const empty = reader.word(),
            kind = reader.word();
        if (kind > 2 || empty > 1) throw new Error("Unsupported Revolution fluid");
        reader.word();
        const color = Array.from({ length: 3 }, () => reader.double());
        const sector = reader.word();
        const maxDepth = reader.double();
        reader.double();
        const minDepth = reader.double();
        reader.block();
        const corners = Array.from({ length: 4 }, () => ({
            base: Array.from({ length: 3 }, () => reader.double()),
            axis: Array.from({ length: 3 }, () => reader.double()),
        }));
        const normals = Array.from({ length: 2 }, () => [
            reader.double(),
            reader.double(),
            reader.double(),
        ]);
        const glow = decoder.decode(reader.block()).toLowerCase();
        sections.push({
            ...box,
            normals,
            glow,
            reflection,
            id,
            sector,
            acid: kind === 2,
            lava: kind === 1,
            color,
            corners,
            maxDepth,
            minDepth,
            empty: Boolean(empty),
        });
    }
    return sections;
}

// Gate records follow the exits. Their terrain rectangle is stored right before
// the controller state (004276e6 and 00424167).
function readGates(reader) {
    reader.position += 4;
    const count = reader.word();
    if (count > 256) throw new RangeError("Invalid gate count");
    return Array.from({ length: count }, () => {
        const position = { x: reader.double(), y: reader.double(), depth: reader.double() };
        reader.position += 18;
        const id = reader.data.getUint16(reader.position, true);
        reader.position += 3;
        const left = reader.word(),
            right = reader.word(),
            top = reader.word(),
            bottom = reader.word();
        const mode = reader.word(),
            state = reader.word();
        const limit = reader.word(),
            counterX = reader.word(),
            counterY = reader.word(),
            direction = reader.word() | 0;
        if (
            mode > 2 ||
            left >= right ||
            right > COLUMNS ||
            bottom >= top ||
            top > ROWS ||
            ![1, 2].includes(state)
        )
            throw new Error("Unsupported gate");
        return {
            id,
            left,
            right,
            bottom,
            top,
            soundOrigin: position,
            open: state === 1,
            mode,
            limit,
            counterX,
            counterY,
            direction,
        };
    });
}

export function readGameplay(bytes, text = decoder.decode(bytes)) {
    const reader = new Reader(bytes);
    const { paths, enemies, schools } = readInitialState(reader, text);
    let exitEnd, hatchEnd;
    const models = [],
        hatches = [],
        levers = [],
        pads = [],
        portals = [],
        gravityPads = [],
        speedGates = [],
        traps = [],
        lights = [],
        exits = [];
    for (const match of text.matchAll(/\w+\.a3d/g)) {
        if (match[0] === "fish.a3d" || match[0] === "teleport_fx.a3d") continue;
        const offset = match.index - 4;
        const model = readModel(bytes, offset);
        reader.position = model.end;
        // The common object header (00423271) ends with enabled, visible and ID.
        // Mobile traps wrap the same STAT record as stationary ones in a DYNA record.
        model.position = {
            x: reader.data.getFloat64(offset - 51, true),
            y: reader.data.getFloat64(offset - 43, true),
            depth: reader.data.getFloat64(offset - 35, true),
        };
        model.dynamic = text.slice(offset - 63, offset - 59) === "DYNA";
        model.id = reader.data.getUint16(offset - 9, true);
        model.enabled = Boolean(reader.bytes[offset - 11]);
        if (model.path === "PlaceHolder.a3d") {
            pads.push(readSwitch(reader, model));
            continue;
        }
        if (model.path.startsWith("light_")) {
            model.light = lights.length;
            lights.push({ id: model.id, enabled: model.enabled });
        }
        models.push(model);
        if (model.path === "teleport.a3d") {
            model.loop = true;
            portals.push(readPortal(reader, model, models));
        }
        if (model.path === "anti_grav.a3d") {
            model.gravityPad = gravityPads.length;
            gravityPads.push(readSwitch(reader, model));
        }
        if (model.path === "speedup_two_way.a3d") {
            model.loop = true;
            model.speedGate = speedGates.length;
            speedGates.push(readSwitch(reader, model));
        }
        // The serialized model origin can differ from the spawn point.
        if (model.path.startsWith("Entrance") || model.path.startsWith("Exit")) {
            model.lightOrigin = model.position;
        }
        if (model.path.startsWith("Entrance")) {
            hatches.push(readHatch(reader, model));
            // 004487d0 is followed by the initial camera's entrance index.
            // Only the word after the last entrance belongs to the camera.
            hatchEnd = reader.position;
        }
        if (model.path.startsWith("Exit")) {
            reader.position++;
            const exit = bounds(reader);
            reader.position += 8;
            exit.species = reader.word();
            model.balloon = exits.length;
            exit.x = model.lightOrigin.x;
            exit.y = model.lightOrigin.y;
            exit.depth = model.position.depth;
            exit.departing = Boolean(reader.word());
            exits.push(exit);
            exitEnd = reader.position;
        }
        if (model.path === "lever.a3d") {
            model.lever = levers.length;
            levers.push(readSwitch(reader, model));
        }
        if (model.path === "pressure_pad.a3d") {
            model.pad = pads.length;
            pads.push(readSwitch(reader, model));
        }
        if (
            ["Crab.a3d", "deathroller.a3d", "Scorp.a3d", "robin.a3d", "buzzsaw.a3d"].includes(
                model.path,
            )
        ) {
            model.trap = traps.length;
            traps.push(readTrap(reader, model, paths));
        }
    }
    if (!hatches.length || !exits.length) throw new RangeError("Missing level object");
    const ids = new Set(portals.map((portal) => portal.id));
    if (portals.some((portal) => !ids.has(portal.destination)))
        throw new Error("Missing teleporter destination");
    reader.position = hatchEnd;
    const initialColumn = hatches[reader.word()]?.position.x ?? COLUMNS / 2;
    reader.position = exitEnd;
    const gates = readGates(reader);
    const water = readWater(reader, text);
    return {
        hatches,
        initialColumn,
        enemies,
        schools,
        lights,
        exits,
        gates,
        portals,
        gravityPads,
        speedGates,
        inventory: readInventory(reader),
        models,
        levers,
        pads,
        traps,
        water,
    };
}

export function readLevel(bytes, id) {
    const reader = new Reader(bytes);
    const level = reader.block();
    const world = readWorld(level, id);
    const text = decoder.decode(level);
    const gameplay = readGameplay(level, text);
    const start = text.indexOf(
        "\x09\0\0\0Object 09",
        text.slice(0, 65536).toLowerCase().indexOf("levels\\"),
    );
    if (start < 0) throw new Error("Missing Revolution scenery");
    const scenery = readScenery(level, start);
    const outside = readAtlas(reader);
    const inside = readAtlas(reader);
    return { ...world, gameplay, scenery, outside, inside };
}
