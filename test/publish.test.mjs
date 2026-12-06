import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "node:test";

import ghpages from "gh-pages";

import { publishSite } from "../scripts/publish.mjs";

const exec = promisify(execFile);

test("publishing includes assets despite inherited ignore rules, keeping main untouched", async () => {
    const directory = await mkdtemp(join(tmpdir(), "lemmings-publish-test-"));
    const remote = join(directory, "remote.git");
    const source = join(directory, "source");
    const site = join(directory, "site");
    const user = { name: "Publish Test", email: "publish@example.invalid" };
    const git = async (...args) => (await exec("git", args, { cwd: source })).stdout.trim();
    try {
        await mkdir(source);
        await mkdir(join(site, "assets"), { recursive: true });
        await exec("git", ["init", "--bare", remote]);
        await git("init", "--initial-branch=main");
        await git("config", "user.name", user.name);
        await git("config", "user.email", user.email);
        await git("config", "core.hooksPath", "/dev/null");
        await git("remote", "add", "origin", remote);
        const ignore = "/assets/*\n!/assets/README.txt\n";
        await writeFile(join(source, ".gitignore"), ignore);
        await writeFile(join(source, "index.html"), "<title>Old site</title>\n");
        await git("add", ".");
        await git("commit", "-m", "Initial site");
        await git("push", "origin", "main:main", "main:gh-pages");
        const originalMain = await git("rev-parse", "main");

        const asset = Buffer.from([0x4c, 0x45, 0x4d, 0x00, 0xff]);
        await writeFile(join(site, "index.html"), "<title>Published site</title>\n");
        await writeFile(join(site, "assets", "main.dat"), asset);
        await publishSite(site, { repo: remote, user });
        await git("fetch", "origin");
        const published = await exec("git", ["show", "origin/gh-pages:assets/main.dat"], {
            cwd: source,
            encoding: "buffer",
        });
        assert.deepEqual(published.stdout, asset);
        assert.match(await git("show", "origin/gh-pages:index.html"), /Published site/);
        assert.equal(await git("show", "origin/gh-pages:.nojekyll"), "");
        await assert.rejects(git("show", "origin/gh-pages:.gitignore"));
        assert.equal(await git("rev-parse", "origin/main"), originalMain);
        assert.equal(await readFile(join(source, ".gitignore"), "utf8"), ignore);
        await assert.rejects(git("show", "origin/main:assets/main.dat"));
    } finally {
        await rm(ghpages.getCacheDir(remote), { recursive: true, force: true });
        await rm(directory, { recursive: true, force: true });
    }
});
