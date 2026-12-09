import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const root = new URL("../", import.meta.url);
const sourceDirectory = new URL("dos/the-lemmings-chronicles/cd-audio/", root);
const outputDirectory = fileURLToPath(new URL("assets/the-lemmings-chronicles/cd-audio/", root));
const { values } = parseArgs({
    options: {
        bitrate: { type: "string", default: "192" },
        help: { type: "boolean", short: "h" },
    },
});

if (values.help) {
    console.log("Usage: node scripts/convert-chronicles-cd-audio.mjs [--bitrate 192]");
    console.log("Requires FFmpeg with libopus. Bitrate is in kb/s; original WAVs are preserved.");
} else {
    const bitrateKbps = Number(values.bitrate);
    if (!Number.isInteger(bitrateKbps) || bitrateKbps < 6 || bitrateKbps > 510) {
        throw new Error("Bitrate must be an integer between 6 and 510 kb/s.");
    }
    await convertTracks(bitrateKbps);
}

function sha256(bytes) {
    return createHash("sha256").update(bytes).digest("hex");
}

async function convertTracks(bitrateKbps) {
    // CD track 1 contains game data; tracks 2 through 9 contain stereo music.
    const tracks = Array.from({ length: 8 }, (_, index) => {
        const track = index + 2;
        const stem = `track${String(track).padStart(2, "0")}`;
        return { track, stem, source: fileURLToPath(new URL(`${stem}.wav`, sourceDirectory)) };
    });
    for (const { source } of tracks) {
        if (!(await stat(source)).isFile()) throw new Error(`Missing WAV file: ${source}`);
    }
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });

    await mkdir(outputDirectory, { recursive: true });
    const temporary = await mkdtemp(join(outputDirectory, ".convert-"));
    try {
        const manifest = {
            codec: "opus",
            container: "ogg",
            bitrateKbps,
            vbr: true,
            sampleRate: 48000,
            channels: 2,
            tracks: [],
        };
        for (const { track, stem, source } of tracks) {
            const file = `${stem}.opus`;
            const output = join(temporary, file);
            console.log(`Converting ${stem}.wav to ${file} (${bitrateKbps} kb/s VBR)`);
            execFileSync(
                "ffmpeg",
                [
                    "-nostdin",
                    "-hide_banner",
                    "-loglevel",
                    "error",
                    "-y",
                    "-i",
                    source,
                    "-map",
                    "0:a:0",
                    "-map_metadata",
                    "-1",
                    "-vn",
                    "-c:a",
                    "libopus",
                    "-b:a",
                    `${bitrateKbps}k`,
                    "-vbr",
                    "on",
                    "-application",
                    "audio",
                    "-compression_level",
                    "10",
                    "-frame_duration",
                    "20",
                    "-ar",
                    "48000",
                    "-ac",
                    "2",
                    "-f",
                    "opus",
                    output,
                ],
                { stdio: "inherit" },
            );
            const encoded = await readFile(output);
            manifest.tracks.push({
                track,
                file,
                source: `dos/the-lemmings-chronicles/cd-audio/${stem}.wav`,
                sourceSha256: sha256(await readFile(source)),
                sha256: sha256(encoded),
                bytes: encoded.length,
            });
        }
        await writeFile(join(temporary, "sources.json"), `${JSON.stringify(manifest, null, 4)}\n`);
        // Publish only after every track has encoded successfully.
        for (const { stem } of tracks) {
            await rename(join(temporary, `${stem}.opus`), join(outputDirectory, `${stem}.opus`));
        }
        await rename(join(temporary, "sources.json"), join(outputDirectory, "sources.json"));
        console.log(`Converted ${tracks.length} CD tracks to ${outputDirectory}`);
    } finally {
        await rm(temporary, { recursive: true, force: true });
    }
}
