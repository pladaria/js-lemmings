export default Object.freeze({
    id: "xmas-1991",
    title: "Xmas Lemmings 1991",
    year: 1991,
    engine: "classic",
    supported: true,
    load: async () => (await import("./configuration.mjs")).default,
});
