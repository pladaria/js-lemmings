export default Object.freeze({
    id: "holiday-1994",
    title: "Holiday Lemmings 1994",
    year: 1994,
    engine: "classic",
    supported: true,
    load: async () => (await import("./configuration.mjs")).default,
});
