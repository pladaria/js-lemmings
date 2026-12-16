import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "node:test";

import { gunzipSync } from "node:zlib";
import ghpages from "gh-pages";

import { prepareSite, publishSite } from "../scripts/publish.mjs";

const exec = promisify(execFile);

test("the published site contains game HTML entries that work under a project prefix", async () => {
    const directory = await mkdtemp(join(tmpdir(), "lemmings-page-entries-"));
    try {
        await prepareSite(directory);
        const fonts = "src/engines/revolution/assets/fonts";
        const source = new URL("../" + fonts + "/", import.meta.url);
        const files = await readdir(source).catch((error) => {
            if (error.code === "ENOENT") return null;
            throw error;
        });
        if (files) {
            const generated = files.filter((name) => /\.(png|json)$/.test(name));
            assert.deepEqual((await readdir(join(directory, fonts))).sort(), generated.sort());
        }
        for (const name of ["intro", "sha-walk", "c-lev15", "e-lev10", "the-end"]) {
            const path = `assets/the-lemmings-chronicles/movie/${name}.fli`;
            const original = await readFile(new URL("../" + path, import.meta.url));
            const compressed = await readFile(join(directory, path + ".gz"));
            assert.ok(compressed.length < original.length);
            assert.deepEqual(gunzipSync(compressed), original);
            await assert.rejects(readFile(join(directory, path)), { code: "ENOENT" });
        }
        const root = await readFile(join(directory, "index.html"), "utf8");
        assert.match(root, /<base href="\.\/"/);
        assert.ok(!root.includes("data-game="));
        for (const id of [
            "lemmings",
            "oh-no-more-lemmings",
            "xmas-1991",
            "xmas-1992",
            "holiday-1993",
            "holiday-1994",
            "lemmings-2",
            "the-lemmings-chronicles",
        ]) {
            const page = await readFile(join(directory, id, "index.html"), "utf8");
            assert.ok(page.includes(`<body data-game="${id}">`));
            const base = new URL("../", `https://example.test/js-lemmings/${id}/`);
            for (const name of ["index.mjs", "styles.css", "src/ui/icons/settings.svg"]) {
                assert.equal(new URL(name, base).pathname, `/js-lemmings/${name}`);
                assert.ok((await readFile(join(directory, name))).length > 0);
            }
        }
        for (const name of [
            "src/engines/chronicles/game.mjs",
            "src/games/revolution/credits.json",
            "assets/revolution/credits.mp4",
            "src/engines/revolution/assets/images/take-2-interactive.webp",
            "src/engines/revolution/assets/images/tarantula-studios.webp",
            "src/engines/revolution/assets/images/psygnosis.webp",
            "src/engines/revolution/assets/images/lemmings-revolution.webp",
            "src/engines/revolution/assets/images/hud-icons.webp",
            "src/engines/revolution/assets/images/map-nodes.webp",
            "src/engines/revolution/assets/images/level-map-16x9.webp",
            "src/engines/revolution/assets/images/level-map-4x3.webp",
            "assets/the-lemmings-chronicles/levels/level001.dat",
            "assets/the-lemmings-chronicles/audio/gravis/tune002.hmi",
            "assets/the-lemmings-chronicles/audio/gravis/bd1.pat",
            "assets/the-lemmings-chronicles/cd-audio/track02.opus",
        ])
            assert.ok((await readFile(join(directory, name))).length > 0);
    } finally {
        await rm(directory, { recursive: true, force: true });
    }
});

test("publishing includes ignored assets and leaves main untouched", async () => {
    const directory = await mkdtemp(join(tmpdir(), "lemmings-publish-test-"));
    const remote = join(directory, "remote.git");
    const source = join(directory, "source");
    const site = join(directory, "site");
    const user = { name: "Publish Test", email: "publish@example.invalid" };
    const git = async (...args) => (await exec("git", args, { cwd: source })).stdout.trim();
    try {
        await mkdir(source);
        await mkdir(join(site, "assets", "lemmings"), { recursive: true });
        await exec("git", ["init", "--bare", remote]);
        await git("init", "--initial-branch=main");
        await git("config", "user.name", user.name);
        await git("config", "user.email", user.email);
        await git("config", "core.hooksPath", "/dev/null");
        await git("remote", "add", "origin", remote);
        const ignore = "/assets/**\n!/assets/**/\n!/assets/**/README.txt\n";
        await writeFile(join(source, ".gitignore"), ignore);
        await writeFile(join(source, "index.html"), "<title>Old site</title>\n");
        await git("add", ".");
        await git("commit", "-m", "Initial site");
        await git("push", "origin", "main:main", "main:gh-pages");
        const originalMain = await git("rev-parse", "main");

        const asset = Buffer.from([0x4c, 0x45, 0x4d, 0x00, 0xff]);
        await writeFile(join(site, "index.html"), "<title>Published site</title>\n");
        await writeFile(join(site, "assets", "lemmings", "main.dat"), asset);
        await publishSite(site, { repo: remote, user });
        await git("fetch", "origin");
        const published = await exec("git", ["show", "origin/gh-pages:assets/lemmings/main.dat"], {
            cwd: source,
            encoding: "buffer",
        });
        assert.deepEqual(published.stdout, asset);
        assert.match(await git("show", "origin/gh-pages:index.html"), /Published site/);
        assert.equal(await git("show", "origin/gh-pages:.nojekyll"), "");
        await assert.rejects(git("show", "origin/gh-pages:.gitignore"));
        assert.equal(await git("rev-parse", "origin/main"), originalMain);
        assert.equal(await readFile(join(source, ".gitignore"), "utf8"), ignore);
        await assert.rejects(git("show", "origin/main:assets/lemmings/main.dat"));
    } finally {
        await rm(ghpages.getCacheDir(remote), { recursive: true, force: true });
        await rm(directory, { recursive: true, force: true });
    }
});
