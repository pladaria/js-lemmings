export default Object.freeze({
    id: "lemmings",
    title: "Lemmings",
    year: 1991,
    engine: "classic",
    supported: true,
    load: async () => (await import("./configuration.mjs")).default,
});
