import { readEffectBank } from "./effects.mjs";
import { readGusConfiguration, readGusPatch } from "./patch.mjs";
import { readHmiSong } from "./hmi.mjs";

const decoder = new TextDecoder("ascii");
const number = (id) => String(id).padStart(3, "0");

/** Original samples and per-song instrument banks; sharps remain literal filename characters. */
export class ChroniclesAudioResources {
    constructor(repository) {
        this.repository = repository;
        this.patches = new Map();
        this.songs = new Map();
    }

    loadEffects() {
        return Promise.all(
            ["ind", "raw"].map((extension) => this.repository.read(`audio/sfx001.${extension}`)),
        ).then((bytes) => readEffectBank(...bytes));
    }

    loadPatch(name) {
        if (!this.patches.has(name)) {
            const pending = this.repository.read(`audio/gravis/${name}`).then(readGusPatch);
            this.patches.set(name, pending);
            pending.catch(() => this.patches.delete(name));
        }
        return this.patches.get(name);
    }

    loadSong(id) {
        if (!Number.isInteger(id) || id < 2 || id > 10)
            return Promise.reject(new RangeError("Unknown Chronicles HMI song"));
        if (!this.songs.has(id)) {
            const pending = this.readSong(id);
            this.songs.set(id, pending);
            pending.catch(() => this.songs.delete(id));
        }
        return this.songs.get(id);
    }

    async readSong(id) {
        const path = `audio/gravis/tune${number(id)}`;
        const [bytes, settings] = await Promise.all([
            this.repository.read(`${path}.hmi`),
            this.repository.read(`${path}.ini`),
        ]);
        const configuration = readGusConfiguration(decoder.decode(settings));
        const patches = await Promise.all(
            [...configuration.melodic.values(), ...configuration.percussion.values()].map(
                async (entry) => [entry.patch, await this.loadPatch(entry.patch)],
            ),
        );
        return { song: readHmiSong(bytes), configuration, patches: new Map(patches) };
    }

    cdURL(track) {
        return this.repository.url(`cd-audio/track${String(track).padStart(2, "0")}.opus`).href;
    }
}
