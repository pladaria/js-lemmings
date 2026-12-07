export default Object.freeze({
    id: "holiday-1993",
    title: "Holiday Lemmings 1993",
    year: 1993,
    engine: "classic",
    supported: true,
    load: async () => (await import("./configuration.mjs")).default,
});
