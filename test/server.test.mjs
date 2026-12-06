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
    assert.match((await request("/src/engine/session.mjs")).headers["Content-Type"], /javascript/);
    assert.equal((await request("/assets/oddtable.dat")).status, 200);
    const icon = await request("/src/ui/icons/settings.svg");
    assert.equal(icon.status, 200);
    assert.equal(icon.headers["Content-Type"], "image/svg+xml");
    assert.match(icon.body, /<svg/);
    assert.equal((await request("/%2e%2e%2fdos/vgalemmi.exe")).status, 404);
});
