import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { decodeResource } from "../src/engines/tribes/assets/compression.mjs";
import { readForm } from "../src/engines/tribes/assets/iff.mjs";
import { readFrontendPalettes, readSpriteBank } from "../src/engines/tribes/assets/graphics.mjs";

// Development-only capture: export original artwork poses, never a runtime GAL/CPU interpreter.
const root = new URL("../", import.meta.url);
const temporary = await mkdtemp(join(tmpdir(), "tribes-cinematics-"));
try {
    const scenes = {};
    for (const [name, bank] of [
        ["intro", "intro"],
        ["waking", "waking"],
        ["dayvill", "talisman"],
        ["talisman", "talisman"],
        ["catast", "talisman"],
        ["middle", "middle"],
        ["talis2", "talisman"],
        ["endscene", "endscene"],
    ]) {
        const form = readForm(
            new Uint8Array(
                await readFile(new URL(`assets/lemmings-2/introdat/gfxiffs/${bank}.iff`, root)),
            ),
        );
        const sprites = readSpriteBank(form, { frontend: true });
        scenes[name] = {
            bank,
            counts: sprites.animations.map((frames) => frames.length),
            frames: sprites.animations.map((frames) =>
                frames.map(({ x, y, shape }) => [x, y, shape.width, shape.height]),
            ),
            palettes: readFrontendPalettes(form).map((palette) => [...palette]),
            script: [
                ...decodeResource(
                    new Uint8Array(
                        await readFile(
                            new URL(`assets/lemmings-2/introdat/scripts/${name}.gal`, root),
                        ),
                    ),
                ),
            ],
        };
    }
    const input = join(temporary, "input.json");
    const output = join(temporary, "output.json");
    await writeFile(input, JSON.stringify(scenes));
    execFileSync(
        process.env.TRIBES_PYTHON ?? "python3",
        [fileURLToPath(new URL("disasm/lemmings-2/reference-cinematics.py", root)), input, output],
        { stdio: "inherit" },
    );
    const recordings = JSON.parse(await readFile(output, "utf8"));
    for (const edition of Object.values(recordings))
        for (const scene of Object.values(edition)) {
            const poses = [];
            const indices = new Map();
            const intern = (pose) => {
                const key = JSON.stringify(pose);
                if (!indices.has(key)) {
                    indices.set(key, poses.length);
                    poses.push(pose);
                }
                return indices.get(key);
            };
            scene.frames = scene.frames.map(([ticks, visible, paint, palette, restore, cues]) => [
                ticks,
                visible.map(intern),
                paint.map(intern),
                palette,
                restore,
                cues,
            ]);
            scene.poses = poses;
        }
    await writeFile(
        new URL("src/games/lemmings-2/cinematics.generated.mjs", root),
        "// Original intro artwork poses captured offline; no executable instructions.\n" +
            `export default ${JSON.stringify(recordings)};\n`,
    );
} finally {
    await rm(temporary, { recursive: true, force: true });
}
