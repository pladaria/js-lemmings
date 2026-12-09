export default Object.freeze({
    id: "lemmings-2",
    title: "Lemmings 2: The Tribes",
    year: 1993,
    engine: "tribes",
    supported: true,
    levelCount: 120,
    load: async () => (await import("./configuration.mjs")).default,
});
