import assert from "node:assert/strict";
import { once } from "node:events";
import { Writable } from "node:stream";
import { test } from "node:test";

import { readFile } from "node:fs/promises";
import { gamePages, renderGamePage } from "../scripts/game-pages.mjs";
import { serve } from "../scripts/serve.mjs";

async function request(url, headers = {}) {
    const response = new Writable({
        write(chunk, encoding, done) {
            this.body += chunk.toString();
            done();
        },
    });
    response.body = "";
    response.writeHead = function (status, headers) {
        this.status = status;
        this.headers = headers;
        return this;
    };
    const finished = once(response, "finish");
    await serve({ url, headers }, response);
    await finished;
    return response;
}

test("only the development server marks the selector and game pages as DEV", async () => {
    const template = await readFile(new URL("../index.html", import.meta.url), "utf8");
    assert.doesNotMatch(template, /__DEV__/);
    for (const game of gamePages) assert.doesNotMatch(renderGamePage(template, game), /__DEV__/);
    for (const path of ["/", "/index.html", "/revolution/", "/revolution/index.html"]) {
        const { body, headers } = await request(path);
        assert.match(body, /<script>window\.__DEV__ = true;<\/script>.*<\/head>/);
        assert.equal(headers["Content-Length"], Buffer.byteLength(body));
    }
});

test("static routing serves the complete project and refuses paths outside it", async () => {
    const root = await request("/");
    assert.match(root.body, /type="module"/);
    assert.match(root.body, /id="game-loading" role="status" hidden/);
    assert.match(
        (await request("/src/engines/classic/engine/session.mjs")).headers["Content-Type"],
        /javascript/,
    );
    assert.equal((await request("/assets/lemmings/oddtable.dat")).status, 200);
    for (const resource of [
        "frontend/gfxiffs/menu.iff",
        "ark.anm",
        "audio/main.med",
        "audio/basic.8svx",
        "music/sblast.voc",
    ])
        assert.equal((await request(`/assets/lemmings-2/${resource}`)).status, 200);
    assert.equal(
        (await request("/assets/lemmings-2/music/sblast.voc")).headers["Content-Type"],
        "application/octet-stream",
    );
    const locale = await request("/src/games/revolution/locales/es.json");
    assert.equal(locale.status, 200);
    assert.match(locale.headers["Content-Type"], /application\/json/);
    assert.equal(JSON.parse(locale.body).languageName, "Español");
    assert.equal((await request("/package.json")).status, 404);
    const icon = await request("/src/ui/icons/settings.svg");
    assert.equal(icon.status, 200);
    assert.equal(icon.headers["Content-Type"], "image/svg+xml");
    assert.match(icon.body, /<svg/);
    assert.equal((await request("/%2e%2e%2fdos/lemmings/vgalemmi.exe")).status, 404);
});

test("Revolution serves the opening logos as PNGs", async () => {
    for (const name of ["take-2-interactive", "tarantula-studios", "psygnosis"]) {
        const image = await request(`/src/engines/revolution/assets/images/${name}.png`);
        assert.equal(image.status, 200);
        assert.equal(image.headers["Content-Type"], "image/png");
    }
});

test("Revolution serves the HUD atlas as WebP", async () => {
    const atlas = await request("/src/engines/revolution/assets/images/hud-icons.webp");
    assert.equal(atlas.status, 200);
    assert.equal(atlas.headers["Content-Type"], "image/webp");
    assert.equal(atlas.body.slice(0, 4), "RIFF");
});

test("Revolution serves generated fonts without exposing the source files", async () => {
    const dir = "/src/engines/revolution/assets/fonts/";
    for (const name of ["hobo", "pt-serif", "roboto"]) {
        const atlas = await request(dir + name + ".png");
        assert.equal(atlas.headers["Content-Type"], "image/png");
        const metrics = await request(dir + name + ".json");
        assert.match(metrics.headers["Content-Type"], /application\/json/);
        assert.equal(JSON.parse(metrics.body).atlas.type, "msdf");
        assert.equal((await request(dir + name + ".ttf")).status, 404);
    }
    assert.equal((await request(dir + "ffonts.net.txt")).status, 404);
});

test("each implemented game has a direct HTML entry and a canonical directory URL", async () => {
    for (const id of [
        "lemmings",
        "oh-no-more-lemmings",
        "xmas-1991",
        "xmas-1992",
        "holiday-1993",
        "holiday-1994",
        "lemmings-2",
        "the-lemmings-chronicles",
        "revolution",
    ]) {
        const redirect = await request(`/${id}?test=1`);
        assert.equal(redirect.status, 308);
        assert.equal(redirect.headers.Location, `/${id}/?test=1`);
        for (const path of [`/${id}/`, `/${id}/index.html`]) {
            const page = await request(path);
            assert.equal(page.status, 200);
            assert.match(page.body, /<base href="\.\.\/"/);
            assert.ok(page.body.includes(`<body data-game="${id}">`));
            assert.match(page.body, /id="game-selector"[^>]* hidden/);
            assert.match(page.body, /id="game-loading" role="status">Loading .+…<\/div>/);
            assert.match(page.body, /src="index.mjs"/);
        }
    }
    assert.equal((await request("/unknown-game/")).status, 404);
});

test("the server handles Chronicles formats and encoded GUS patch names", async () => {
    for (const resource of [
        "levels/perm001.obs",
        "styles/temp001.obj",
        "styles/temp001.frl",
        "styles/temp001.blk",
        "graphics/tribe004.ind",
        "graphics/tribe004.cmp",
        "graphics/tribe004.pal",
        "graphics/font.din",
        "graphics/font.del",
        "graphics/pointer.raw",
        "front/logo.pcx",
        "audio/gravis/tune002.hmi",
        "audio/gravis/tune002.ini",
        "audio/gravis/p_f%232.pat",
    ]) {
        const response = await request(`/assets/the-lemmings-chronicles/${resource}`);
        assert.equal(response.status, 200, resource);
        assert.equal(response.headers["Content-Type"], "application/octet-stream", resource);
    }
    const track = await request("/assets/the-lemmings-chronicles/cd-audio/track02.opus");
    assert.equal(track.status, 200);
    assert.equal(track.headers["Content-Type"], "audio/ogg");
});

test("the server serves the recording and captions for every Chronicles demo", async () => {
    for (let id = 995; id <= 999; id++) {
        const path = `/assets/the-lemmings-chronicles/levels/replay/level${id}`;
        const recording = await request(`${path}.rep`);
        const captions = await request(`${path}.txt`);
        assert.equal(recording.status, 200);
        assert.equal(recording.headers["Content-Type"], "application/octet-stream");
        assert.ok(recording.headers["Content-Length"] > 0);
        assert.equal(captions.status, 200);
        assert.equal(captions.headers["Content-Type"], "text/plain; charset=utf-8");
        assert.ok(captions.body.trim());
    }
});

test("local Chronicles movies support partial gzip requests", async () => {
    const path = "/assets/the-lemmings-chronicles/movie/intro.fli.gz";
    const part = await request(path, { range: "bytes=0-127" });
    assert.equal(part.status, 206);
    assert.equal(part.headers["Content-Type"], "application/gzip");
    assert.equal(part.headers["Content-Encoding"], undefined);
    assert.equal(part.headers["Content-Length"], 128);
    assert.match(part.headers["Content-Range"], /^bytes 0-127\/\d+$/);
    const size = Number(part.headers["Content-Range"].split("/")[1]);
    const last = await request(path, { range: `bytes=${size - 1}-${size + 50}` });
    assert.equal(last.status, 206);
    assert.equal(last.headers["Content-Length"], 1);
    const missing = await request(path, { range: `bytes=${size}-` });
    assert.equal(missing.status, 416);
    assert.equal(missing.headers["Content-Range"], `bytes */${size}`);
});
