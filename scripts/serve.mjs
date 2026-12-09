import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gamePages, renderGamePage } from "./game-pages.mjs";
const root = resolve(fileURLToPath(new URL("../", import.meta.url)));
const types = {
    ".med": "application/octet-stream",
    ".8svx": "application/octet-stream",
    ".voc": "application/octet-stream",
    ".html": "text/html; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".svg": "image/svg+xml",
    ".dat": "application/octet-stream",
    ".iff": "application/octet-stream",
    ".anm": "application/octet-stream",
};
export async function serve(request, response) {
    try {
        const url = new URL(request.url, "http://localhost");
        let path = decodeURIComponent(url.pathname);
        const game = gamePages.find((entry) =>
            [`/${entry.id}`, `/${entry.id}/`, `/${entry.id}/index.html`].includes(path),
        );
        if (game) {
            if (path === `/${game.id}`) {
                response.writeHead(308, { Location: `/${game.id}/${url.search}` }).end();
            } else {
                const template = await readFile(resolve(root, "index.html"), "utf8");
                response
                    .writeHead(200, {
                        "Content-Type": types[".html"],
                        "Cache-Control": "no-cache",
                    })
                    .end(renderGamePage(template, game));
            }
            return;
        }
        if (path === "/") path = "/index.html";
        const file = resolve(root, "." + path),
            ext = extname(file);
        if (!file.startsWith(root + sep) || !types[ext] || !(await stat(file)).isFile()) {
            response.writeHead(404).end("Not found");
            return;
        }
        response.writeHead(200, { "Content-Type": types[ext], "Cache-Control": "no-cache" });
        createReadStream(file).pipe(response);
    } catch {
        response.writeHead(404).end("Not found");
    }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    const port = Number(process.env.PORT ?? 8000);
    createServer(serve)
        .on("error", (error) => {
            console.error(error.message);
            process.exitCode = 1;
        })
        .listen(port, "0.0.0.0", () => console.log(`http://localhost:${port}/`));
}
