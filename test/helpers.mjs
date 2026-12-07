import gameDefinition from "../src/games/lemmings/definition.mjs";
import { readFile } from "node:fs/promises";

import { readArchive } from "../src/engines/classic/assets/archive.mjs";
import { loadLevel } from "../src/engines/classic/assets/levels.mjs";
import { AssetRepository } from "../src/engines/classic/assets/repository.mjs";
import { GameSession } from "../src/engines/classic/engine/session.mjs";

/** Record sound requests without starting browser audio during simulation tests. */
class RecordingAudio {
    effect(name) {
        this.lastEffect = name;
    }
    stop() {}
}

export const definition = await gameDefinition.load();
export const repository = new AssetRepository(definition);
repository.read = async (name) => new Uint8Array(await readFile(new URL(name, repository.baseURL)));
export const main = readArchive(await repository.read("main.dat"));
export const createGame = async (index) =>
    GameSession.create(repository, await loadLevel(repository, index), main, new RecordingAudio());
export const step = (game, count) => {
    for (let i = 0; i < count; i++) game.tick();
};
