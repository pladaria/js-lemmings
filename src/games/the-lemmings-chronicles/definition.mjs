export default Object.freeze({
    id: "the-lemmings-chronicles",
    title: "The Lemmings Chronicles",
    year: 1994,
    engine: "chronicles",
    supported: true,
    levelCount: 90,
    load: async () => (await import("./configuration.mjs")).default,
});
