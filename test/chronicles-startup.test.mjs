import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fetchChroniclesAsset } from "./chronicles-local-fetch.mjs";
import { ChroniclesResources } from "../src/engines/chronicles/assets/resources.mjs";
import {
    ChroniclesStartup,
    StartupPhase,
    chroniclesStartupSequence,
} from "../src/engines/chronicles/frontend/startup.mjs";
import {
    ChroniclesFrontendFade,
    ChroniclesFrontendPalette,
} from "../src/engines/chronicles/frontend/palettes.mjs";

const reference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-startup.json", import.meta.url)),
);
const fadeReference = JSON.parse(
    await readFile(new URL("fixtures/chronicles-frontend-fades.json", import.meta.url)),
);
const paletteBank = await readFile(
    new URL("../assets/the-lemmings-chronicles/graphics/fpal.dat", import.meta.url),
);
function resources() {
    return new ChroniclesResources(
        { assetsURL: new URL("../assets/the-lemmings-chronicles/", import.meta.url) },
        { fetch: fetchChroniclesAsset },
    );
}

test("startup logos, palettes, BIOS waits and interruption match all 32 original routes", () => {
    for (const entry of reference.cases) {
        const sequence = chroniclesStartupSequence({
            svgaMap: entry.svga,
            svgaAvailable: entry.available && entry.capable,
        });
        const visible = entry.interrupt < 0 ? sequence : sequence.slice(0, entry.interrupt + 1);
        const events = visible.flatMap(({ picture, ticks }) => [
            ["show", `${picture}.pcx`, ChroniclesFrontendPalette[picture]],
            ["wait", ticks],
            ["fade-out"],
        ]);
        assert.deepEqual(events, entry.events);
        assert.equal(entry.intro, entry.interrupt < 0);
    }
});

test("all original frontend fade palettes match every captured DAC upload", () => {
    for (const entry of fadeReference.cases) {
        const palette = paletteBank.subarray(entry.palette * 768, (entry.palette + 1) * 768);
        const fade = new ChroniclesFrontendFade(palette, entry.direction);
        const digest = createHash("sha256");
        let count = 0;
        do {
            fade.step();
            digest.update(fade.colors);
            count++;
        } while (!fade.finished);
        assert.equal(count, entry.frames, JSON.stringify(entry));
        assert.equal(digest.digest("hex"), entry.digest, JSON.stringify(entry));
    }
});

test("frontend pictures use the selected FPAL palette instead of embedded PCX colors", async () => {
    const assets = resources();
    try {
        for (const [name, id] of Object.entries(ChroniclesFrontendPalette)) {
            const picture = await assets.loadPicture(name);
            assert.equal(picture.paletteBits, 6);
            assert.deepEqual(
                picture.palette,
                Uint8Array.from(
                    paletteBank.subarray(id * 768, (id + 1) * 768),
                    (component) => component & 63,
                ),
            );
        }
    } finally {
        assets.destroy();
    }
});

test("logo input suppresses the entire intro and waits for the fade to finish", async () => {
    const assets = resources(),
        music = [],
        completed = [];
    const flow = new ChroniclesStartup(assets, {
        onMusic: (id) => music.push(id),
        onComplete: () => completed.push(true),
    });
    try {
        await flow.start();
        const initial = flow.render().pixels.slice();
        flow.skip();
        assert.equal(flow.phase, StartupPhase.FADE_IN);
        while (flow.phase === StartupPhase.FADE_IN) flow.step();
        assert.equal(flow.current.picture, "psy");
        assert.deepEqual(flow.render().pixels, initial);
        flow.step({ biosTicks: 27 });
        assert.equal(flow.phase, StartupPhase.LOGO);
        flow.skip();
        assert.equal(flow.phase, StartupPhase.FADE_OUT);
        assert.deepEqual(completed, []);
        while (flow.phase === StartupPhase.FADE_OUT) flow.step();
        await flow.pending;
        assert.deepEqual(completed, [true]);
        assert.deepEqual(music, []);
        assert.equal(flow.phase, StartupPhase.COMPLETE);
    } finally {
        flow.destroy();
        assets.destroy();
    }
});

test("uninterrupted SVGA logos start the original 320x200 intro with GUS cue 110", async () => {
    const assets = resources(),
        music = [],
        completed = [];
    const flow = new ChroniclesStartup(assets, {
        onMusic: (id) => music.push(id),
        onComplete: () => completed.push(true),
    });
    try {
        await flow.start({ svgaMap: true });
        assert.deepEqual([flow.render().width, flow.render().height], [640, 480]);
        while (flow.phase !== StartupPhase.MOVIE) {
            flow.step({ biosTicks: 1 });
            await flow.pending;
        }
        assert.deepEqual(music, [110]);
        assert.deepEqual([flow.render().width, flow.render().height], [320, 200]);
        assert.equal(flow.movie.index, 0);
        flow.step({ milliseconds: flow.movie.frameDuration - 1 });
        assert.equal(flow.movie.index, 0);
        flow.step({ milliseconds: 1 });
        assert.equal(flow.movie.index, 1);
        flow.skip();
        assert.deepEqual(completed, [true]);
        assert.equal(flow.phase, StartupPhase.COMPLETE);
    } finally {
        flow.destroy();
        assets.destroy();
    }
});
