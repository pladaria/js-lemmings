import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);
// Original-game fixtures can exceed execFile's default 1 MiB stdout limit.
const gitOptions = { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 };

let prettier;
try {
    prettier = await import("prettier");
} catch {
    console.error("Prettier is not installed. Run npm install before committing.");
    process.exit(1);
}

const { stdout } = await run(
    "git",
    ["diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"],
    gitOptions,
);
const files = stdout.split("\0").filter(Boolean);

let failed = false;
for (const file of files) {
    try {
        const info = await prettier.getFileInfo(file, { ignorePath: ".prettierignore" });
        if (info.ignored || !info.inferredParser) continue;

        // Check the staged version, preserving any unstaged or partially staged edits.
        const { stdout: source } = await run("git", ["show", `:${file}`], gitOptions);
        const config = await prettier.resolveConfig(file);
        if (!(await prettier.check(source, { ...config, filepath: file }))) {
            console.error(`Prettier: ${file} needs formatting.`);
            failed = true;
        }
    } catch (error) {
        console.error(`Prettier: ${file}: ${error.message}`);
        failed = true;
    }
}

if (failed) {
    console.error("Run npm run format, stage the changes, and retry the commit.");
    process.exitCode = 1;
}
