export default Object.freeze({
    id: "oh-no-more-lemmings",
    title: "Oh No! More Lemmings",
    year: 1991,
    engine: "classic",
    supported: true,
    load: async () => (await import("./configuration.mjs")).default,
});
