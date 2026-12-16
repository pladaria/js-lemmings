import { QuadBatch } from "./quads.mjs";

// CREDITS.AVI is silent. Keep its cue points in source frames but interpolate
// between them at the display refresh rate, including the final black pause.
const FPS = 25;
const WIDTH = 640;
const HEIGHT = 360;
const FADE = 15;
const SCENES = [
    { name: "legal", start: 3, end: 128 },
    { name: "take2", start: 129, end: 254 },
    { name: "tarantula", start: 255, end: 380 },
    { name: "psygnosis", start: 381, end: 506 },
    { name: "roll", start: 507, end: 1606 },
];
export const CREDITS_DURATION = 1635 / FPS;

export function creditsFrame(seconds) {
    const frame = seconds * FPS;
    const scene = SCENES.find(({ start, end }) => frame >= start && frame < end);
    if (!scene) return { name: "black", opacity: 0 };
    return {
        name: scene.name,
        opacity: Math.min(1, (frame - scene.start) / FADE, (scene.end - frame) / FADE),
        // The first title reaches the lower edge at 21 seconds and travels
        // 18 reference pixels every five frames.
        scroll: HEIGHT - (seconds - 21) * 90,
    };
}

function layoutLine(metrics, text, center, baseline, em) {
    const letters = Array.from(text, (c) => metrics.glyphs[c]);
    const width = letters.reduce((sum, [advance]) => sum + advance, 0) * em;
    const scale = em / metrics.atlas.size;
    const glyphs = [];
    let pen = center - width / 2;
    for (const [advance, left, top, x, y, w, h] of letters) {
        if (w) {
            glyphs.push({
                x: pen + left * em,
                y: baseline + top * em,
                width: w * scale,
                height: h * scale,
                source: { x, y, width: w, height: h },
            });
        }
        pen += advance * em;
    }
    return { baseline, glyphs };
}

export function layoutCredits({ legal, roll }, serif, roboto) {
    return {
        legal: legal.map(([baseline, text]) => layoutLine(serif, text, WIDTH / 2, baseline, 11.5)),
        roll: roll.flatMap(({ center, top, lines }) =>
            lines.map((text, i) => layoutLine(roboto, text, center, top + 18 + i * 30, 23.5)),
        ),
    };
}

export class OpeningCredits {
    constructor(gl, assets) {
        this.gl = gl;
        this.assets = assets;
        this.lines = layoutCredits(assets.text, assets.serif.metrics, assets.roboto.metrics);
        this.restore();
    }

    restore() {
        const { serif, roboto, take2, tarantula, psygnosis } = this.assets;
        const batch = new QuadBatch(this.gl, WIDTH, HEIGHT);
        this.batch = batch;
        this.serif = batch.uploadBitmap(serif.image, serif.metrics.atlas.distanceRange);
        this.roboto = batch.uploadBitmap(roboto.image, roboto.metrics.atlas.distanceRange);
        this.take2 = batch.uploadBitmap(take2);
        this.tarantula = batch.uploadBitmap(tarantula);
        this.psygnosis = batch.uploadBitmap(psygnosis);
    }

    drawLines(font, lines, offset) {
        for (const { baseline, glyphs } of lines) {
            const y = baseline + offset;
            if (y < -12) continue;
            if (y > HEIGHT + 24) break;
            for (const glyph of glyphs) {
                this.batch.draw(
                    font,
                    glyph.x,
                    glyph.y + offset,
                    glyph.width,
                    glyph.height,
                    glyph.source,
                );
            }
        }
    }

    draw(seconds) {
        const { gl, batch } = this;
        const { name, opacity, scroll } = creditsFrame(seconds);
        batch.begin(true);
        // Keep the entire sequence, including moving text, inside the 16:9 movie area.
        const scale = Math.min(gl.drawingBufferWidth / WIDTH, gl.drawingBufferHeight / HEIGHT);
        const w = Math.round(WIDTH * scale),
            h = Math.round(HEIGHT * scale);
        gl.viewport((gl.drawingBufferWidth - w) >> 1, (gl.drawingBufferHeight - h) >> 1, w, h);
        if (name === "legal") {
            batch.draw(this.take2, 0, 0, WIDTH, HEIGHT, this.take2, [
                46 / 255,
                40 / 255,
                112 / 255,
                1,
            ]);
            this.drawLines(this.serif, this.lines.legal, 0);
        } else if (name === "take2" || name === "tarantula") {
            batch.draw(this[name], 0, 0, WIDTH, HEIGHT);
        } else if (name === "psygnosis") {
            // Preserve the circular owl in the restored artwork at the original height.
            const height = 244;
            const width = (height * this.psygnosis.width) / this.psygnosis.height;
            batch.rect(0, 0, WIDTH, HEIGHT, [1, 1, 1, 1]);
            batch.draw(this.psygnosis, (WIDTH - width) / 2, 56, width, height);
        } else if (name === "roll") {
            batch.rect(0, 0, WIDTH, HEIGHT, [23 / 255, 22 / 255, 113 / 255, 1]);
            this.drawLines(this.roboto, this.lines.roll, scroll);
        }
        if (opacity < 1) batch.rect(0, 0, WIDTH, HEIGHT, [0, 0, 0, 1 - opacity]);
        batch.end();
    }

    destroy() {
        this.batch.destroy();
        this.assets.close();
    }
}
