export default Object.freeze({
    id: "lemmings",
    title: "Lemmings",
    year: 1991,
    engine: "classic",
    supported: true,
    levelCount: 120,
    progress: {
        key: "js-lemmings.progress.lemmings",
        legacyKey: "lemmings.vga.progress.v1",
    },
    load: async () => (await import("./configuration.mjs")).default,
});
