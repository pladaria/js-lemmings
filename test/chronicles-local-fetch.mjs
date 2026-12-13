import { createReadStream, existsSync } from "node:fs";
import { readFile } from "node:fs/promises";

/** Serve local movie files incrementally, like the browser, including raw-only checkouts. */
export async function fetchChroniclesAsset(url) {
    if (url.pathname.includes("/movie/")) {
        if (!existsSync(url)) return new Response(null, { status: 404 });
        return new Response(createReadStream(url));
    }
    return { ok: true, arrayBuffer: () => readFile(url) };
}
