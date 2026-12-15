export default Object.freeze({
    id: "revolution-2000",
    title: "Lemmings Revolution",
    year: 2000,
    engine: "revolution",
    supported: true,
    status: "Preview",
    graphics: "webgl2",
    levelCount: 102,
    load: async () => (await import("./configuration.mjs")).default,
});
