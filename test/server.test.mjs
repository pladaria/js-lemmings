import assert from "node:assert/strict";
import { once } from "node:events";
import { Writable } from "node:stream";
import { test } from "node:test";

import { serve } from "../scripts/serve.mjs";

async function request(url) {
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
    await serve({ url }, response);
    await finished;
    return response;
}
test("static routing serves the complete project and refuses paths outside it", async () => {
    assert.match((await request("/")).body, /type="module"/);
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
    const icon = await request("/src/ui/icons/settings.svg");
    assert.equal(icon.status, 200);
    assert.equal(icon.headers["Content-Type"], "image/svg+xml");
    assert.match(icon.body, /<svg/);
    assert.equal((await request("/%2e%2e%2fdos/lemmings/vgalemmi.exe")).status, 404);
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
    ]) {
        const redirect = await request(`/${id}?test=1`);
        assert.equal(redirect.status, 308);
        assert.equal(redirect.headers.Location, `/${id}/?test=1`);
        for (const path of [`/${id}/`, `/${id}/index.html`]) {
            const page = await request(path);
            assert.equal(page.status, 200);
            assert.match(page.body, /<base href="\.\.\/"/);
            assert.ok(page.body.includes(`<body data-game="${id}">`));
            assert.match(page.body, /src="index.mjs"/);
        }
    }
    assert.equal((await request("/unknown-game/")).status, 404);
});
