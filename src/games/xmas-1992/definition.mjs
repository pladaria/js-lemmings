export default Object.freeze({
    id: "xmas-1992",
    title: "Xmas Lemmings 1992",
    year: 1992,
    engine: "classic",
    supported: true,
    load: async () => (await import("./configuration.mjs")).default,
});
