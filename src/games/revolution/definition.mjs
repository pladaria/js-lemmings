export default Object.freeze({
    id: "revolution",
    title: "Lemmings Revolution",
    year: 2000,
    engine: "revolution",
    supported: true,
    status: "Preview",
    graphics: "webgl2",
    levelCount: 102,
    progress: { legacyKey: "js-lemmings.progress.revolution-2000" },
    load: async () => (await import("./configuration.mjs")).default,
});
