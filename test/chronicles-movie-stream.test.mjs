import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { gzipSync } from "node:zlib";
import { ChroniclesMovie } from "../src/engines/chronicles/assets/movie.mjs";
import { ChroniclesResources } from "../src/engines/chronicles/assets/resources.mjs";
import { ChroniclesStartup, StartupPhase } from "../src/engines/chronicles/frontend/startup.mjs";
import { fetchChroniclesAsset } from "./chronicles-local-fetch.mjs";

const assetsURL = new URL("../assets/the-lemmings-chronicles/", import.meta.url);

test("streaming reproduces every FLI frame and palette with bounded read-ahead", async () => {
    const resources = new ChroniclesResources({ assetsURL }, { fetch: fetchChroniclesAsset });
    try {
        const files = await readdir(new URL("movie/", assetsURL));
        for (const name of files.filter((name) => name.endsWith(".fli"))) {
            const original = new ChroniclesMovie(
                await readFile(new URL("movie/" + name, assetsURL)),
            );
            const movie = resources.openMovie(name.slice(0, -4));
            assert.equal(await movie.ready, movie);
            assert.equal(movie.frameDuration, original.frameDuration);
            assert.equal(movie.frameCount, original.frameCount);
            assert.equal(movie.queue.length, Math.ceil(3000 / movie.frameDuration));
            for (let index = 0; index < movie.frameCount; index++) {
                await movie.pending;
                const actual = movie.advance(index ? movie.frameDuration : 0);
                const expected = original.next();
                assert.equal(movie.index, index);
                assert.deepEqual(actual.pixels, expected.pixels);
                assert.deepEqual(actual.palette, expected.palette);
                assert.ok(movie.queue.length <= movie.capacity);
            }
            await movie.pending;
            assert.equal(movie.advance(movie.frameDuration), null);
            movie.cancel();
        }
        assert.equal(resources.repository.cache.size, 0);
    } finally {
        resources.destroy();
    }
});

test("fragmented gzip starts before EOF and resumes without losing frames", async () => {
    const raw = await readFile(new URL("movie/sha-walk.fli", assetsURL));
    const compressed = gzipSync(raw);
    let source;
    const stream = new ReadableStream({
        start(controller) {
            source = controller;
        },
    });
    const resources = new ChroniclesResources(
        { assetsURL },
        {
            fetch: async (url) => {
                assert.ok(url.pathname.endsWith("/sha-walk.fli.gz"));
                return new Response(stream);
            },
        },
    );
    try {
        const events = [];
        const movie = resources.openMovie("sha-walk", (waiting) => events.push(waiting));
        for (let i = 0; i < 420000; i += 1000) source.enqueue(compressed.subarray(i, i + 1000));
        await movie.ready;
        movie.advance();
        for (let i = 0; i < movie.capacity; i++) movie.advance(movie.frameDuration);
        const stalled = movie.index;
        assert.equal(stalled, movie.capacity - 1);
        assert.deepEqual(events, [true]);
        movie.advance(5000);
        assert.equal(movie.index, stalled);
        source.enqueue(compressed.subarray(420000));
        source.close();
        await movie.pending;
        movie.advance(0);
        assert.deepEqual(events, [true, false]);
        assert.equal(movie.index, stalled + 1);
    } finally {
        resources.destroy();
    }
});

test("skipping during logos or buffering aborts only the intro", async () => {
    for (const phase of [StartupPhase.LOGO, StartupPhase.BUFFERING]) {
        let signal;
        const resources = new ChroniclesResources(
            { assetsURL },
            {
                fetch: async (url, options) => {
                    if (!url.pathname.endsWith(".gz")) return fetchChroniclesAsset(url);
                    signal = options.signal;
                    return new Response(new ReadableStream());
                },
            },
        );
        const startup = new ChroniclesStartup(resources);
        try {
            await startup.start();
            assert.equal(signal.aborted, false);
            while (startup.phase !== phase) {
                startup.step({ biosTicks: 1 });
                if (startup.phase !== phase) await startup.pending;
            }
            startup.skip();
            assert.equal(signal.aborted, true);
            assert.equal(resources.repository.controller.signal.aborted, false);
            while (startup.phase === StartupPhase.FADE_OUT) startup.step();
            await startup.pending;
            assert.equal(startup.phase, StartupPhase.COMPLETE);
        } finally {
            startup.destroy();
            resources.destroy();
        }
    }
});

test("a single gzip decoder spans consecutive ranges through the last movie frame", async () => {
    const original = await readFile(new URL("movie/sha-walk.fli", assetsURL));
    const compressed = gzipSync(original);
    let offset = 0;
    const resources = new ChroniclesResources(
        { assetsURL },
        {
            fetch: async (url, { headers }) => {
                const [, start, last] = /^bytes=(\d+)-(\d+)$/.exec(headers.Range);
                assert.equal(Number(start), offset);
                const end = Math.min(Number(last) + 1, compressed.length);
                const data = compressed.subarray(offset, end);
                offset = end;
                return new Response(data, {
                    status: 206,
                    headers: { "Content-Range": `bytes ${start}-${end - 1}/${compressed.length}` },
                });
            },
        },
    );
    try {
        const movie = resources.openMovie("sha-walk");
        await movie.ready;
        const reference = new ChroniclesMovie(original);
        for (let i = 0; i < reference.frameCount; i++) {
            await movie.pending;
            assert.deepEqual(movie.advance(i ? movie.frameDuration : 0), reference.next());
        }
        await movie.pending;
        assert.equal(offset, compressed.length);
        assert.equal(movie.advance(movie.frameDuration), null);
    } finally {
        resources.destroy();
    }
});
