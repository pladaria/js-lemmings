export async function fetchResource(url, signal) {
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error("Cannot load " + url + " (" + response.status + ")");
    return response;
}

export async function loadBundle(url, signal) {
    const response = await fetchResource(url, signal);
    const stream = response.body.pipeThrough(new DecompressionStream("gzip"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function loadPng(path, signal) {
    const url = new URL("../assets/" + path + ".png", import.meta.url);
    return (await fetchResource(url, signal)).blob();
}

async function loadFont(name, signal) {
    const url = new URL("../assets/fonts/" + name + ".json", import.meta.url);
    const [metrics, png] = await Promise.all([
        fetchResource(url, signal).then((response) => response.json()),
        loadPng("fonts/" + name, signal),
    ]);
    // MSDF channels encode distances and must survive the upload unchanged.
    const image = await createImageBitmap(png, { colorSpaceConversion: "none" });
    if (image.width !== metrics.atlas.width || image.height !== metrics.atlas.height) {
        image.close();
        throw new Error(name + " atlas dimensions do not match its metrics");
    }
    return { metrics, image };
}

export async function loadHobo(signal) {
    try {
        return await loadFont("hobo", signal);
    } catch (error) {
        if (signal.aborted) throw error;
        console.warn("Unable to load Hobo, using the original Revolution font.", error);
        return null;
    }
}

export async function loadCredits(url, signal) {
    const logo = async (name) => createImageBitmap(await loadPng("images/" + name, signal));
    const resources = await Promise.allSettled([
        fetchResource(url, signal).then((response) => response.json()),
        loadFont("pt-serif", signal),
        loadFont("roboto", signal),
        logo("take-2-interactive"),
        logo("tarantula-studios"),
        logo("psygnosis"),
    ]);
    const [text, serif, roboto, take2, tarantula, psygnosis] = resources.map((r) => r.value);
    const close = () => {
        for (const image of [serif?.image, roboto?.image, take2, tarantula, psygnosis])
            image?.close();
    };
    const failure = resources.find((r) => r.status === "rejected");
    if (failure) {
        close();
        if (!signal.aborted) console.warn("Unable to load Revolution credits.", failure.reason);
        return null;
    }
    return { text, serif, roboto, take2, tarantula, psygnosis, close };
}
