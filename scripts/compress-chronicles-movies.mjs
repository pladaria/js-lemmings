import { createReadStream, createWriteStream } from "node:fs";
import { readdir, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createGzip } from "node:zlib";

const directory = fileURLToPath(
    new URL("../assets/the-lemmings-chronicles/movie/", import.meta.url),
);

/** Keep original FLI files intact and only expose complete gzip files. */
export async function compressChroniclesMovies() {
    const files = await readdir(directory).catch((error) => {
        if (error.code === "ENOENT") return [];
        throw error;
    });
    for (const name of files.filter((name) => name.endsWith(".fli"))) {
        const source = join(directory, name);
        const target = source + ".gz";
        const existing = await stat(target).catch((error) => {
            if (error.code !== "ENOENT") throw error;
        });
        if (existing && existing.mtimeMs >= (await stat(source)).mtimeMs) continue;
        const temporary = `${target}.${process.pid}.tmp`;
        try {
            await pipeline(
                createReadStream(source),
                createGzip({ level: 9 }),
                createWriteStream(temporary),
            );
            await rename(temporary, target);
        } finally {
            await rm(temporary, { force: true });
        }
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
    await compressChroniclesMovies();
