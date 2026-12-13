import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { GAMES } from "../src/catalog.mjs";

export const gamePages = GAMES.filter((game) => game.supported);

/** Use one HTML template for the selector and every independently addressable game. */
export function renderGamePage(template, game) {
    const escape = (text) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
    return template
        .replace('<base href="./" />', '<base href="../" />')
        .replace("<title>JS Lemmings</title>", `<title>${escape(game.title)} — JS Lemmings</title>`)
        .replace("<body>", `<body data-game="${game.id}">`)
        .replace(
            '<div id="game-loading" role="status" hidden></div>',
            `<div id="game-loading" role="status">Loading ${escape(game.title)}…</div>`,
        );
}

export async function writeGamePages(directory) {
    const template = await readFile(join(directory, "index.html"), "utf8");
    await Promise.all(
        gamePages.map(async (game) => {
            const target = join(directory, game.id);
            await mkdir(target, { recursive: true });
            await writeFile(join(target, "index.html"), renderGamePage(template, game));
        }),
    );
}
