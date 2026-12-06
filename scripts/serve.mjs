import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const root = resolve(fileURLToPath(new URL("../", import.meta.url)));
const types = {
    ".html": "text/html; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".svg": "image/svg+xml",
    ".dat": "application/octet-stream",
};
export async function serve(request, response) {
    try {
        const url = new URL(request.url, "http://localhost");
        let path = decodeURIComponent(url.pathname);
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
        .listen(port, "127.0.0.1", () => console.log(`http://localhost:${port}/`));
}
