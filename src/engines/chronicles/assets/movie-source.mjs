// Limit speculative downloads while the logos play. Fetch can otherwise buffer the entire movie.
const RANGE_BYTES = 512 * 1024;

function movieRanges(first, request) {
    let response = first;
    let reader = null;
    let offset = 0;
    let end, size;

    return new ReadableStream(
        {
            async pull(controller) {
                while (true) {
                    if (!reader) {
                        if (offset) response = await request(offset);
                        const range = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(
                            response.headers.get("Content-Range"),
                        );
                        if (response.status !== 206 || !range || Number(range[1]) !== offset)
                            throw new Error("Unexpected FLI byte range");
                        end = Number(range[2]) + 1;
                        size = Number(range[3]);
                        if (end <= offset || end > size || end > offset + RANGE_BYTES)
                            throw new Error("Invalid FLI byte range");
                        reader = response.body.getReader();
                    }
                    const { done, value } = await reader.read();
                    if (!done) {
                        offset += value.length;
                        controller.enqueue(value);
                        return;
                    }
                    if (offset !== end) throw new RangeError("Truncated FLI byte range");
                    reader = null;
                    if (offset === size) {
                        controller.close();
                        return;
                    }
                }
            },
            cancel() {
                return reader?.cancel();
            },
        },
        { highWaterMark: 0 },
    );
}

/** Join the compressed ranges before decompression. Each movie is a single gzip member. */
export async function openMovieSource(repository, name, signal) {
    const original = `movie/${name}.fli`;
    const url = repository.url(original + ".gz");
    const request = (offset) =>
        repository.fetch(url, {
            signal,
            headers: { Range: `bytes=${offset}-${offset + RANGE_BYTES - 1}` },
        });
    let response = await request(0);
    // Raw-only checkouts and static servers without range support still stream sequentially.
    const raw = response.status === 404;
    if (raw) response = await repository.fetch(repository.url(original), { signal });
    if (!response.ok) throw new Error(`Unable to load ${original}: ${response.status}`);
    signal.throwIfAborted();
    if (raw || response.headers.get("Content-Encoding") === "gzip") return response.body;
    const compressed = response.status === 206 ? movieRanges(response, request) : response.body;
    return compressed.pipeThrough(new DecompressionStream("gzip"));
}
