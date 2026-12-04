import { readFile } from "node:fs/promises";

import { readArchive } from "../src/assets/archive.mjs";
import { loadLevel } from "../src/assets/levels.mjs";
import { AssetRepository } from "../src/assets/repository.mjs";
import { GameSession } from "../src/engine/session.mjs";
import { AudioStub } from "../src/platform/audio.mjs";

export const repository = new AssetRepository();
repository.read = async (name) =>
    new Uint8Array(await readFile(new URL("../assets/" + name, import.meta.url)));
export const main = readArchive(await repository.read("main.dat"));
export const createGame = async (index) =>
    GameSession.create(repository, await loadLevel(repository, index), main, new AudioStub());
export const step = (game, count) => {
    for (let i = 0; i < count; i++) game.tick();
};
