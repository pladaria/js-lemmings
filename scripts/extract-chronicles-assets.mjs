import { createHash } from "node:crypto";
import { copyFile, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { compressChroniclesMovies } from "./compress-chronicles-movies.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const source = join(root, "dos/the-lemmings-chronicles");
const output = join(root, "assets/the-lemmings-chronicles");
const sources = [];

async function visit(directory) {
    const entries = await readdir(directory, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
        const path = join(directory, entry.name);
        const name = relative(source, path).replaceAll("\\", "/").toLowerCase();
        if (name === "cd-audio" || name === "audio/sndblstr") continue;
        if (entry.isDirectory()) {
            await visit(path);
            continue;
        }
        // Browser assets contain original data only, never DOS executables or native drivers.
        if (/\.(exe|bat|drv|bnk|wav)$/i.test(name)) continue;
        const bytes = await readFile(path);
        const target = join(output, name);
        await mkdir(dirname(target), { recursive: true });
        await copyFile(path, target);
        sources.push({
            file: name,
            source: relative(root, path).replaceAll("\\", "/"),
            bytes: bytes.length,
            sha256: createHash("sha256").update(bytes).digest("hex"),
        });
    }
}

await visit(source);
await compressChroniclesMovies();
await writeFile(join(output, "sources.json"), `${JSON.stringify(sources, null, 4)}\n`);
console.log(
    `Copied ${sources.length} original Chronicles data files; existing CD Opus assets preserved.`,
);
