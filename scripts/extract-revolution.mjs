import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";

const source = new URL("../win/revolution-2000/", import.meta.url);
const assets = new URL("../assets/revolution/", import.meta.url);
const entries = new Map();

// LEMBOX stores paths, offsets and lengths in three parallel arrays.
function indexBox(box) {
    if (box.toString("ascii", 0, 6) !== "LEMBOX") throw new Error("Invalid LEMBOX header");
    const count = box.readUInt32LE(6);
    const offsets = 14 + box.readUInt32LE(10);
    const sizes = offsets + 4 + 4 * count;
    if (box.readUInt32LE(offsets) !== count || box.readUInt32LE(sizes) !== count)
        throw new Error("Invalid LEMBOX index");
    let pos = 14;
    for (let i = 0; i < count; i++) {
        const length = box.readUInt32LE(pos);
        pos += 4;
        const name = box
            .toString("latin1", pos, pos + length)
            .toUpperCase()
            .replaceAll("\\", "/");
        pos += length;
        const start = box.readUInt32LE(offsets + 4 + i * 4);
        const end = start + box.readUInt32LE(sizes + 4 + i * 4);
        if (end > box.length) throw new RangeError("Truncated resource " + name);
        entries.set(name, box.subarray(start, end));
    }
    if (pos !== offsets) throw new Error("Invalid LEMBOX names");
}

function resource(name) {
    const data = entries.get(name);
    if (!data) throw new Error("Missing Revolution resource " + name);
    return data;
}

indexBox(await readFile(new URL("LEMMINGS.BOX", source)));
// Use the archive bundled with the June executable, ahead of the CD's older PATCH.BOX.
const installer = fileURLToPath(new URL("Lemmings Revolution Patch/lempatch.exe", source));
indexBox(
    execFileSync("unrar", ["p", "-inul", installer, "patch.box"], { maxBuffer: 16 * 1024 * 1024 }),
);
await mkdir(assets, { recursive: true });
const map = resource("COMPILED/LEVELMAP.DAT");
await writeFile(new URL("levelmap.dat", assets), map);
async function writeBundle(name, resources) {
    const parts = [];
    for (const bytes of resources) {
        const length = Buffer.alloc(4);
        length.writeUInt32LE(bytes.length);
        parts.push(length, bytes);
    }
    await writeFile(new URL(name + ".gz", assets), gzipSync(Buffer.concat(parts), { level: 1 }));
}

let count = 0;
for (const [path, data] of entries) {
    const id = /^COMPILED\/([A-Z0-9_]+)\.LVL$/.exec(path)?.[1];
    if (!id) continue;
    const resources = [data];
    for (const side of ["OUT", "INN"])
        for (let y = 0; y < 3; y++)
            for (let x = 0; x < 8; x++)
                resources.push(resource(`TEXTURES/CYLINDER/${id}/${side}_${id}_${x}_${y}HI.BMP`));
    await writeBundle(id.toLowerCase(), resources);
    count++;
}

function modelTextures(models, shared) {
    const textures = [];
    for (const [path, data] of entries) {
        const match = /^TEXTURES\/(MODELS\/([^/]+)\/[^/]+|[^/]+)\.BMP$/.exec(path);
        if (!match || !(match[2] ? models.has(match[2]) : shared.test(match[1]))) continue;
        textures.push(Buffer.from(match[1].toLowerCase()), data);
        if (path.includes("/^")) textures.push(resource(path.replace(/\.BMP$/, ".ALF")));
    }
    return textures;
}

async function writeActors(name, variant, sheetCount) {
    const models = new Set([
        "ENTRANCE" + variant,
        "EXIT" + variant,
        "LEVER",
        "PIPE_SUPPLY",
        "PIPE_DRAINAGE",
        "CRAB",
        "DEATHROLLER",
        "PRESSURE_PAD",
        "ANTI_GRAV",
        "TELEPORT",
        "TELEPORT_FX",
        "SPEEDUP_TWO_WAY",
        "ROBIN",
        "SCORP",
        "BUZZSAW",
        "EXIT_ANY",
        "LIGHT_BLUE",
        "LIGHT_RED",
        "LIGHT_YELLOW",
        "LIGHT_GREEN",
        "PLACEHOLDER",
    ]);
    const species = variant.replace("_", "");
    await writeBundle(name, [
        resource("COMPILED/RELEASERATE.PC"),
        resource("SPRITES/LEMMINGS" + species + "HI.SPR"),
        resource("TEXTURES/_FONTSMALL.BMP"),
        ...Array.from({ length: sheetCount }, (_, i) =>
            resource("TEXTURES/SHEETS/$LEMSHEET" + species + "HI" + i + ".BMP"),
        ),
        ...modelTextures(models, /^(?:_LIMIT[0-9]|\^LIMIT_PANEL)$/),
    ]);
}
await writeActors("lemmings", "", 24);
await writeActors("lemmings-water", "_WATER", 26);
await writeActors("lemmings-acid", "_ACID", 26);
await writeBundle("rats", [
    resource("SPRITES/EVILRATHI.SPR"),
    ...Array.from({ length: 25 }, (_, i) => resource("TEXTURES/SHEETS/$RATSHEETHI" + i + ".BMP")),
]);
await writeBundle("impact", [
    resource("SPRITES/BITS.SPR"),
    resource("TEXTURES/SHEETS/$LEMBITS0.BMP"),
]);
const scenery = new Set(["BG_SAND_MEDIUM", "BG_TREE04", "BG_MINE01", "BG_MINE02", "FISH"]);
await writeBundle("scenery", [
    ...["FIRE", "BUBBLES", "SMOKE"].flatMap((name) => [
        resource("SPRITES/" + name + ".SPR"),
        resource("TEXTURES/SHEETS/_" + name + "0.BMP"),
    ]),
    ...modelTextures(scenery, /^\^(?:WATER_GLOW|LAVA_GLOW|ACID_GLOW)$/),
]);
console.log("Prepared", count, "Revolution levels.");

// The patch keeps the map graph and its link to LEVELMAP.DAT in .rdata.
// These sections have identical file offsets and RVAs in the June executable.
const executable = execFileSync("unrar", ["p", "-inul", installer, "Lemmings Revolution.exe"], {
    maxBuffer: 2 * 1024 * 1024,
});
if (
    executable.readUInt32LE(0xb3948 + 12) !== 130 ||
    executable.readUInt32LE(0xb2e00 + 102 * 28 + 24) !== 4
)
    throw new Error("Unrecognized Revolution campaign tables");
const ui = [
    executable.subarray(0xbf968, 0xbf968 + 4 + 224 * 3), // Glyph height and 224 (x, y, width) records.
    executable.subarray(0xc0790, 0xc0790 + 10 * 20), // Skill icon poses and anchors.
    executable.subarray(0xb2e00, 0xb2e00 + 102 * 28),
    executable.subarray(0xb3948, 0xb3fa8),
    executable.subarray(0xb3fa8, 0xb4050),
    ...["GREYICONS", "BLACKICONS", "ADDITIVEICONS"].map((name) =>
        resource("SPRITES/" + name + ".SPR"),
    ),
];
for (const name of [
    "MAIN_LOGO",
    "SMALL_BACK",
    "LEVEL SELECT BACKGROUND",
    "LEVEL SELECT OBJECTS",
    "LEVEL MASK",
    "^FONT",
    "^TIME",
    "^OUT",
    "^SAVED",
    "^TAB",
    "^TAB_SELECTED",
    "SHEETS/$GREYSCALE0",
    "SHEETS/_BLACKICONS0",
    "SHEETS/_BLACKICONS1",
    "SHEETS/~ADDITIVE0",
    "_BTN_LEFT",
    "_BTN_RIGHT",
    "_CURNOLEM",
    "_CURNOLEMLEFT",
    "_CURNOLEMRIGHT",
    "_CURLEMLEFT",
    "_CURLEMRIGHT",
    "_CURENT",
    "_CUREXIT",
    "_CURLEM",
    "^CURGRAB",
    "_CURMSEDWN",
]) {
    ui.push(Buffer.from(name), resource("TEXTURES/" + name + ".BMP"));
    if (name.startsWith("^")) ui.push(resource("TEXTURES/" + name + ".ALF"));
}
await writeBundle("interface", ui);

// Keep the Windows sample rates and channel layout as input to the Opus encoder.
for (const directory of ["music", "sounds"]) {
    await mkdir(new URL(directory + "/", assets), { recursive: true });
}
for (const [path, wav] of entries) {
    if (!/^(MUSIC|SOUNDS)\/[^/]+\.WAV$/.test(path)) continue;
    const output = new URL(path.slice(0, -4).toLowerCase() + ".opus", assets);
    const stereo = wav.readUInt16LE(22) === 2;
    execFileSync(
        "ffmpeg",
        [
            "-loglevel",
            "error",
            "-y",
            "-f",
            "wav",
            "-i",
            "pipe:0",
            "-c:a",
            "libopus",
            "-b:a",
            stereo ? "192k" : "96k",
            "-vbr",
            "on",
            fileURLToPath(output),
        ],
        { input: wav },
    );
}

// Convert the CD's Indeo 5 movies once. Keep their original frame size and rate.
for (const name of ["credits", "frontend", "complete", "failed", "congrats"]) {
    execFileSync("ffmpeg", [
        "-loglevel",
        "error",
        "-y",
        "-i",
        fileURLToPath(new URL(name.toUpperCase() + ".AVI", source)),
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-crf",
        "17",
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        "-movflags",
        "+faststart",
        fileURLToPath(new URL(name + ".mp4", assets)),
    ]);
}
