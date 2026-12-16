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

async function loadImageBlob(path, signal) {
    const url = new URL("../assets/" + path, import.meta.url);
    return (await fetchResource(url, signal)).blob();
}

async function loadFont(name, signal) {
    const url = new URL("../assets/fonts/" + name + ".json", import.meta.url);
    const [metrics, png] = await Promise.all([
        fetchResource(url, signal).then((response) => response.json()),
        loadImageBlob("fonts/" + name + ".png", signal),
    ]);
    // MSDF channels encode distances and must survive the upload unchanged.
    const image = await createImageBitmap(png, { colorSpaceConversion: "none" });
    if (image.width !== metrics.atlas.width || image.height !== metrics.atlas.height) {
        image.close();
        throw new Error(name + " atlas dimensions do not match its metrics");
    }
    return { metrics, image };
}

async function loadHobo(signal) {
    try {
        return await loadFont("hobo", signal);
    } catch (error) {
        if (signal.aborted) throw error;
        console.warn("Unable to load Hobo, using the original Revolution font.", error);
        return null;
    }
}

async function loadImage(name, signal) {
    // QuadBatch uses premultiplied alpha, including when filtering icon mipmaps.
    return createImageBitmap(await loadImageBlob("images/" + name, signal), {
        premultiplyAlpha: "premultiply",
    });
}

async function loadInterfaceImage(name, signal) {
    try {
        return await loadImage(name, signal);
    } catch (error) {
        if (signal.aborted) throw error;
        console.warn("Unable to load " + name + ", using the original artwork.", error);
        return null;
    }
}

export async function loadEnhancedInterface(signal) {
    const [font, mainLogo, statusIcons] = await Promise.all([
        loadHobo(signal),
        loadInterfaceImage("lemmings-revolution.png", signal),
        loadInterfaceImage("hud-icons.webp", signal),
    ]);
    return {
        font,
        mainLogo,
        statusIcons,
        close() {
            font?.image.close();
            mainLogo?.close();
            statusIcons?.close();
        },
    };
}

export async function loadCredits(url, signal) {
    const resources = await Promise.allSettled([
        fetchResource(url, signal).then((response) => response.json()),
        loadFont("pt-serif", signal),
        loadFont("roboto", signal),
        loadImage("take-2-interactive.png", signal),
        loadImage("tarantula-studios.png", signal),
        loadImage("psygnosis.png", signal),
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
