import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import ghpages from "gh-pages";
import { compressChroniclesMovies } from "./compress-chronicles-movies.mjs";
import { writeGamePages } from "./game-pages.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));

const fonts = join(root, "src/engines/revolution/assets/fonts/");
const movies = join(root, "assets/the-lemmings-chronicles/movie/");
const oldCredits = join(root, "assets/revolution/credits.mp4");

function includeInSite(path) {
    if (path === oldCredits) return false;
    // Only the generated atlas and glyph metrics belong in the site.
    if (path.startsWith(fonts)) return path.endsWith(".png") || path.endsWith(".json");
    return !path.startsWith(movies) || !path.endsWith(".fli");
}

export async function prepareSite(directory) {
    await compressChroniclesMovies();
    const files = [
        "index.html",
        "index.mjs",
        "styles.css",
        "LICENSE",
        "README.md",
        "src",
        "assets",
        "doc",
    ];
    await Promise.all(
        files.map((file) =>
            cp(join(root, file), join(directory, file), {
                recursive: true,
                filter: includeInSite,
            }),
        ),
    );
    await writeGamePages(directory);
}

export function publishSite(directory, options = {}) {
    return new Promise((resolve, reject) => {
        ghpages.publish(
            directory,
            {
                ...options,
                branch: "gh-pages",
                nojekyll: true,
                // A previously published .gitignore must not hide copied game assets.
                // Only the deployment checkout is changed; main keeps its ignore rules.
                beforeAdd: (git) => git.rm(".gitignore"),
            },
            (error) => {
                if (error) reject(error);
                else resolve();
            },
        );
    });
}

async function publish() {
    const directory = await mkdtemp(join(tmpdir(), "js-lemmings-pages-"));
    try {
        await prepareSite(directory);
        await publishSite(directory);
        console.log("Published to the gh-pages branch on origin.");
    } finally {
        await rm(directory, { recursive: true, force: true });
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    publish().catch((error) => {
        console.error("Unable to publish:", error.message);
        process.exitCode = 1;
    });
}
