import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { format, resolveConfig } from "prettier";

// With msdf-atlas-gen 1.3 on PATH, run without arguments for Hobo or use
// node scripts/generate-revolution-font.mjs pt-serif roboto for the opening credits.
const directory = new URL("../src/engines/revolution/assets/fonts/", import.meta.url);
const hoboCharacters = [
    "[0x20,0x7e] [0xa0,0xa5] [0xa7,0xb7] [0xb9,0xcf] [0xd1,0xd6] [0xd8,0xdd]",
    "[0xdf,0xef] [0xf1,0xf6] [0xf8,0xfd] 0xff 0x152 0x153 0x160 0x161 0x178",
    "0x2c6 0x2c9 0x2dc 0x3bc 0x2010 0x2013 0x2014 0x2018 0x2019 0x201c 0x201d",
    "0x2022 0x2030 0x2212 0x2215 0x2219",
].join(" ");

// Printable ASCII plus the copyright sign, en dash and curly apostrophe.
const creditCharacters = "[0x20,0x7e] 0xa9 0x2013 0x2019";
const charsets = new Map([
    ["hobo", hoboCharacters],
    ["pt-serif", creditCharacters],
    ["roboto", creditCharacters],
]);

const names = process.argv.slice(2);
for (const name of names.length ? names : ["hobo"]) {
    const characters = charsets.get(name);
    if (!characters) throw new Error("Unknown Revolution font: " + name);
    const metrics = new URL(name + ".json", directory);
    execFileSync(
        "msdf-atlas-gen",
        [
            "-font",
            name + ".ttf",
            "-chars",
            characters,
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
            name + ".png",
            "-json",
            name + ".json",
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
    await writeFile(
        metrics,
        await format(json, { ...(await resolveConfig(metrics)), parser: "json" }),
    );
}
