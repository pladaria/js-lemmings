import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { format, resolveConfig } from "prettier";

// Run with msdf-atlas-gen 1.3 on PATH and a local copy of hobo.ttf.
// Include the font's printable Latin characters, punctuation and symbols.
const directory = fileURLToPath(
    new URL("../src/engines/revolution/assets/fonts/", import.meta.url),
);
const characters = [
    "[0x20,0x7e] [0xa0,0xa5] [0xa7,0xb7] [0xb9,0xcf] [0xd1,0xd6] [0xd8,0xdd]",
    "[0xdf,0xef] [0xf1,0xf6] [0xf8,0xfd] 0xff 0x152 0x153 0x160 0x161 0x178",
    "0x2c6 0x2c9 0x2dc 0x3bc 0x2010 0x2013 0x2014 0x2018 0x2019 0x201c 0x201d",
    "0x2022 0x2030 0x2212 0x2215 0x2219",
];
const metrics = new URL("../src/engines/revolution/assets/fonts/hobo.json", import.meta.url);
execFileSync(
    "msdf-atlas-gen",
    [
        "-font",
        "hobo.ttf",
        "-chars",
        characters.join(" "),
        "-type",
        "msdf",
        "-size",
        "64",
        "-pxrange",
        "6",
        "-yorigin",
        "top",
        "-nokerning",
        "-imageout",
        "hobo.png",
        "-json",
        "hobo.json",
    ],
    { cwd: directory, stdio: "inherit" },
);

const { atlas, glyphs } = JSON.parse(await readFile(metrics, "utf8"));
const entries = {};
for (const { unicode, advance, planeBounds: plane, atlasBounds: box } of glyphs) {
    // Bearings and advance are in em units. The rectangle is in atlas pixels.
    const values = box
        ? [
              advance,
              plane.left,
              plane.top,
              box.left,
              box.top,
              box.right - box.left,
              box.bottom - box.top,
          ]
        : [advance];
    entries[String.fromCodePoint(unicode)] = values.map((value) => Number(value.toFixed(7)));
}
const json = JSON.stringify({ atlas, glyphs: entries });
await writeFile(metrics, await format(json, { ...(await resolveConfig(metrics)), parser: "json" }));
