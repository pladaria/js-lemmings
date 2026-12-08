import { TribesMenuScene, TribesMapScene } from "./menu.mjs";
import { TribesBriefingScene } from "./briefing.mjs";
import { TribesPreferencesScene } from "./preferences.mjs";
import { TribesSaveScene } from "./saves.mjs";
import { TribesPracticeScene } from "./practice.mjs";
import { TribesResultsScene } from "./results.mjs";
import { TribesAwardsScene } from "./awards.mjs";
import { ArkAnimation } from "../assets/animation.mjs";
import { TribesArkScene, TribesCreditsScene, TribesToughScene } from "./ending.mjs";
import { TribesJoystickScene } from "./joystick.mjs";

/** Scene controllers own their rules; original GAL files are analysis references only. */
export async function createTribesScene(
    name,
    { resources, text, progress, preferences, audio, data },
) {
    if (name === "intro") {
        const { TribesIntroScene } = await import("./cinematic.mjs");
        return TribesIntroScene.load(resources, text, audio, { mono: preferences.value.mono });
    }
    if (name === "ark")
        return new TribesArkScene(new ArkAnimation(await resources.repository.read("ark.anm")));
    if (/^credits-[0-4]$/.test(name)) {
        const chapter = Number(name.slice(-1));
        return new TribesCreditsScene(
            await resources.scenes.load("end", {
                background: `end${chapter + 1}`,
            }),
            text,
            chapter,
        );
    }
    const backgrounds = {
        briefing: "rockwall",
        preferences: "rockwall",
        load: "rockwall",
        save: "rockwall",
        practice: "rockwall",
        results: "rockwall",
        awards: "award",
        joystick: "rockwall",
        tough: "rockwall",
    };
    const graphics = {
        briefing: "info",
        preferences: "prefs",
        save: "load",
        tribes: "map",
        results: "medals",
        awards: "award",
        joystick: "prefs",
    };
    const art = await resources.scenes.load(graphics[name] ?? name, {
        background: backgrounds[name] ?? graphics[name] ?? name,
    });
    switch (name) {
        case "menu":
            return new TribesMenuScene(art, text);
        case "tribes":
            return new TribesMapScene(art, text, progress, data);
        case "briefing":
            return new TribesBriefingScene(art, text, data);
        case "preferences":
            return new TribesPreferencesScene(art, text, preferences);
        case "load":
            return new TribesSaveScene(art, text, progress);
        case "save":
            return new TribesSaveScene(art, text, progress, { save: true });
        case "practice":
            return new TribesPracticeScene(art, text);
        case "results":
            return new TribesResultsScene(art, text, data);
        case "awards":
            return new TribesAwardsScene(art, text, progress, data);
        case "tough":
            return new TribesToughScene(art, text);
        case "joystick":
            return new TribesJoystickScene(art, text);
        default:
            throw new Error(`Unknown Tribes frontend scene: ${name}`);
    }
}
