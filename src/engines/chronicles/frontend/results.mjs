import { CHRONICLES_TRIBES } from "../assets/levels.mjs";
import { TRIBE_COMPLETION_POPULATION } from "../campaign.mjs";
import { LevelEndReason } from "../ending.mjs";
import { ChroniclesResultText } from "../graphics/result-text.mjs";

const SCREEN_WIDTH = 320;
const SCREEN_HEIGHT = 200;
const GLYPH_WIDTH = 8;

function position(levelId) {
    if (levelId > 2000) levelId -= 2000;
    const index = Math.floor(levelId / 100);
    const tribe = CHRONICLES_TRIBES[index];
    const level = levelId % 100;
    if (!tribe || level < 1 || level > 30) throw new RangeError("Invalid Chronicles result level");
    return { tribe: tribe.name.toLowerCase(), level, tribeId: tribe.id };
}

const line = (text, bottom, width = SCREEN_WIDTH) => ({
    text,
    x: Math.floor((width - text.length * GLYPH_WIDTH) / 2),
    bottom,
});

/** Overlay 1:0ac0. Counts include unreleased survivors when the original rescue rule permits it. */
export function chroniclesResultLines({
    levelId,
    saved,
    nuked = false,
    reason = LevelEndReason.NONE,
    learner = false,
    previousPopulation,
}) {
    const { tribe, level } = position(levelId);
    const lines = [line(`${tribe} level ${level}`, 8)];
    if (nuked) lines.push(line("you nuked the level", 153));
    else if (reason === LevelEndReason.TIMEOUT) lines.push(line("out of time", 153));
    else if (reason === LevelEndReason.POPULATION)
        lines.push(line("all lemmings accounted for", 153));
    const summary =
        saved === 0
            ? "you saved no lemmings this time"
            : saved === 1
              ? "you saved just one lemming this time"
              : `you saved ${saved} lemmings this time`;
    lines.push(line(summary, 168));
    const feedback = learner
        ? "you used learner mode"
        : saved === 0
          ? "hard luck"
          : saved === 1
            ? "thats a bit feeble !"
            : saved > previousPopulation
              ? "well done"
              : saved < previousPopulation
                ? "you can do better !"
                : "good work";
    lines.push(line(feedback, 183));
    return lines;
}

/** Overlay 1:095a uses narrower, independently centered lines beside the completion artwork. */
export function chroniclesTribeCompletionLines({ levelId, saved }) {
    const { tribe, tribeId } = position(levelId);
    const completed = saved >= TRIBE_COMPLETION_POPULATION;
    const lines = completed
        ? [
              line("excellent !", 8, 180),
              line("you have completed", 21, 180),
              line(`the ${tribe} tribe`, 32, 172),
              line(`with ${saved} lemmings`, 43, 172),
          ]
        : [
              line("congratulations !", 8, 180),
              line("you have reached the end", 21, 192),
              line(`of the ${tribe} island`, 32, 177),
              line(saved === 1 ? "with 1 lemming" : `with ${saved} lemmings`, 43, 172),
              line("however you must save", 58, 172),
              line(`${TRIBE_COMPLETION_POPULATION} lemmings to`, 69, 172),
              line("complete the tribe", 80, 172),
              line("please go back and", 95, 172),
              line("save some more !", 106, 172),
          ];
    lines.push(line("click mouse to continue", 183));
    return { lines, completedTribe: completed ? tribeId : 0 };
}

/** Original PCX/FONT composition; the game owns screen flow and result eligibility. */
export class ChroniclesResultScreen {
    constructor(picture, font, lines) {
        if (picture.width !== SCREEN_WIDTH || picture.height < SCREEN_HEIGHT)
            throw new RangeError("Invalid Chronicles result background");
        this.frame = {
            width: SCREEN_WIDTH,
            height: SCREEN_HEIGHT,
            pixels: picture.pixels.slice(0, SCREEN_WIDTH * SCREEN_HEIGHT),
            palette: picture.palette,
            paletteBits: picture.paletteBits ?? 8,
        };
        const text = new ChroniclesResultText(font);
        for (const { text: content, x, bottom } of lines) text.draw(this.frame, content, x, bottom);
    }

    render() {
        return this.frame;
    }
}

export async function createChroniclesResultScreen(resources, common, result) {
    const picture = await resources.loadPicture(result.saved ? "success" : "fail");
    return new ChroniclesResultScreen(picture, common.font, chroniclesResultLines(result));
}

export async function createChroniclesTribeCompletionScreen(resources, common, result) {
    const picture = await resources.loadPicture("end1");
    const completion = chroniclesTribeCompletionLines(result);
    return {
        screen: new ChroniclesResultScreen(picture, common.font, completion.lines),
        completedTribe: completion.completedTribe,
    };
}
