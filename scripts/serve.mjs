import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gamePages, renderGamePage } from "./game-pages.mjs";
const root = resolve(fileURLToPath(new URL("../", import.meta.url)));
const revolutionAssets = resolve(root, "src/engines/revolution/assets");
const fonts = resolve(revolutionAssets, "fonts") + sep;
const images = resolve(revolutionAssets, "images") + sep;
const types = {
    ".gz": "application/gzip",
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
    ".opus": "audio/ogg",
    ".mp4": "video/mp4",
    ...Object.fromEntries(
        [
            ".aux",
            ".blk",
            ".cmp",
            ".del",
            ".din",
            ".fgf",
            ".fli",
            ".frl",
            ".hmi",
            ".ind",
            ".ini",
            ".obj",
            ".obs",
            ".pal",
            ".pat",
            ".pcx",
            ".raw",
            ".rep",
            ".sfx",
        ].map((extension) => [extension, "application/octet-stream"]),
    ),
};
export async function serve(request, response) {
    try {
        const url = new URL(request.url, "http://localhost");
        const path = decodeURIComponent(url.pathname);
        const game = gamePages.find((entry) =>
            [`/${entry.id}`, `/${entry.id}/`, `/${entry.id}/index.html`].includes(path),
        );
        if (game && path === `/${game.id}`) {
            response.writeHead(308, { Location: `/${game.id}/${url.search}` }).end();
            return;
        }
        if (game || path === "/" || path === "/index.html") {
            const template = await readFile(resolve(root, "index.html"), "utf8");
            const page = game ? renderGamePage(template, game) : template;
            const html = page.replace("</head>", "<script>window.__DEV__ = true;</script></head>");
            response.writeHead(200, {
                "Content-Type": types[".html"],
                "Cache-Control": "no-cache",
                "Content-Length": Buffer.byteLength(html),
            });
            response.end(request.method === "HEAD" ? undefined : html);
            return;
        }
        const file = resolve(root, "." + path),
            ext = extname(file);
        let type = types[ext];
        if (
            ext === ".json" &&
            (file.startsWith(resolve(root, "src/games") + sep) || file.startsWith(fonts))
        )
            type = "application/json; charset=utf-8";
        if (ext === ".png" && (file.startsWith(fonts) || file.startsWith(images)))
            type = "image/png";
        if (ext === ".webp" && file.startsWith(images)) type = "image/webp";
        if (ext === ".txt" && file.startsWith(resolve(root, "assets") + sep))
            type = "text/plain; charset=utf-8";
        const info = file.startsWith(root + sep) && type && (await stat(file));
        if (!info || !info.isFile()) {
            response.writeHead(404).end("Not found");
            return;
        }
        const headers = {
            "Content-Type": type,
            "Cache-Control": "no-cache",
            "Content-Length": info.size,
        };
        let range;
        if (file.endsWith(".fli.gz") || ext === ".mp4" || ext === ".opus") {
            headers["Accept-Ranges"] = "bytes";
            const match = /^bytes=(\d+)-(\d*)$/.exec(request.headers?.range);
            if (match) {
                const start = Number(match[1]);
                const end = Math.min(Number(match[2] || info.size - 1), info.size - 1);
                if (start > end) {
                    response.writeHead(416, { "Content-Range": `bytes */${info.size}` }).end();
                    return;
                }
                range = { start, end };
                headers["Content-Range"] = `bytes ${start}-${end}/${info.size}`;
                headers["Content-Length"] = end - start + 1;
            }
        }
        response.writeHead(range ? 206 : 200, headers);
        if (request.method === "HEAD") response.end();
        else await pipeline(createReadStream(file, range), response);
    } catch {
        if (!response.headersSent && !response.destroyed) response.writeHead(404).end("Not found");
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
