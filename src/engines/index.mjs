/** Load an engine only after its game is selected. */
export async function loadEngine(id) {
    if (id === "classic") return (await import("./classic/game.mjs")).ClassicGame;
    if (id === "tribes") return (await import("./tribes/game.mjs")).TribesGame;
    if (id === "chronicles") return (await import("./chronicles/game.mjs")).ChroniclesGame;
    throw new Error(`Engine is not implemented: ${id}`);
}
