import { readTerrainMasks } from "../assets/animations.mjs";
import { readArchive } from "../assets/archive.mjs";
import { readSpecial } from "../assets/special.mjs";
import { Terrain } from "../graphics/terrain.mjs";

import { ANIMATION, Lemming } from "./lemming.mjs";
import { InteractionMap, LevelObject, Trigger } from "./objects.mjs";
import { releaseInterval, RULES } from "./rules.mjs";
import { updateLemming } from "./states.mjs";

export const SKILLS = [
    "Climber",
    "Floater",
    "Bomber",
    "Blocker",
    "Builder",
    "Basher",
    "Miner",
    "Digger",
];
export const TICKS_PER_SECOND = RULES.ticksPerSecond;
const WORKING_STATES = {
    // The DOS shrug animation has the same assignment eligibility as a walker.
    Blocker: ["walking", "shrugging", "digging", "building", "bashing", "mining"],
    Builder: ["walking", "shrugging", "digging", "bashing", "mining"],
    Basher: ["walking", "shrugging", "digging", "building", "mining"],
    Miner: ["walking", "shrugging", "digging", "building", "bashing"],
    Digger: ["walking", "shrugging", "building", "bashing", "mining"],
};
export class GameSession {
    static async create(repository, level, main, audio) {
        let graphics = await repository.loadGraphicsSet(level.style);
        let special = null;
        if (level.special) {
            special = readSpecial(
                readArchive(await repository.read(`vgaspec${level.special - 1}.dat`))[0].data,
            );
            // Routines 1a7b and 5377 set both debris and terrain color 0 to DAC (31, 31, 0).
            const debris = [125, 125, 0];
            graphics = graphics.withPalette([
                ...graphics.metadata.palette.slice(0, 7),
                debris,
                debris,
                ...special.palette.slice(1),
            ]);
        }
        const game = new GameSession(
            level,
            graphics,
            readTerrainMasks(main[1].data),
            audio,
            repository.definition.mechanics,
        );
        if (special) {
            for (let s = 0; s < 4; s++)
                game.terrain.stamp(special.strips[s], 320, s * 40, game.palette);
        } else
            for (const tile of level.terrain) {
                const graphic = graphics.terrain.find((t) => t.id === tile.id);
                if (!graphic) throw new Error(`Missing terrain tile ${tile.id}`);
                game.terrain.stamp(graphic.bitmap, tile.x, tile.y, game.palette, {
                    behind: !!(tile.flags & 4),
                    flip: !!(tile.flags & 2),
                    erase: !!(tile.flags & 1),
                });
            }
        return game;
    }
    constructor(level, graphics, masks, audio, mechanics = {}) {
        this.level = level;
        this.graphics = graphics;
        this.masks = masks;
        this.audio = audio;
        this.mechanics = mechanics;
        this.terrain = new Terrain();
        this.palette = graphics.metadata.palette;
        this.lemmings = [];
        this.objects = [];
        this.interactions = new InteractionMap();
        this.releaseRate = level.rate;
        this.skills = level.skills.slice();
        this.releaseTarget = level.total;
        this.spawnCountdown = RULES.firstReleaseDelay;
        this.tickCount = 0;
        this.saved = 0;
        this.remaining = level.minutes * 60;
        this.secondCountdown = RULES.ticksPerDisplayedSecond;
        this.selectedSkill = 0;
        this.ended = false;
        this.paused = false;
        this.entrancesOpen = false;
        this.nuking = false;
        this.nukeIndex = 0;
        this.scrollX = level.startX;
        for (const rect of level.steel) this.interactions.rectangle(rect, Trigger.STEEL);
        for (const instance of level.objects) {
            const graphic = graphics.objects.find((o) => o.id === instance.id);
            if (!graphic) throw new Error(`Missing object ${instance.id}`);
            const object = new LevelObject(instance, graphic);
            this.objects.push(object);
            if (instance.slot < 16)
                this.interactions.rectangle(
                    object.trigger,
                    object.trigger.type,
                    this.objects.length - 1,
                );
        }
        const entrances = this.objects
            .filter((o) => o.entrance)
            .map((o) => ({ x: o.x + 24, y: o.y + 14 }));
        const fallback = { x: 256, y: 0 };
        this.spawnPoints =
            entrances.length === 2
                ? [entrances[0], entrances[1], entrances[1], entrances[0]]
                : entrances.length === 3
                  ? [...entrances, entrances[1]]
                  : Array.from(
                        { length: 4 },
                        (_, i) => entrances[Math.min(i, entrances.length - 1)] ?? fallback,
                    );
    }
    get released() {
        return this.lemmings.length;
    }
    get active() {
        return this.lemmings.reduce((n, lemming) => n + Number(lemming.alive), 0);
    }
    get percent() {
        return this.releaseTarget ? Math.floor((this.saved * 100) / this.releaseTarget) : 0;
    }
    get passed() {
        return this.percent >= Math.floor((this.level.required * 100) / this.level.total);
    }
    get view() {
        return this.scrollX;
    }
    set view(v) {
        this.scrollX = Math.max(RULES.minimumViewX, Math.min(RULES.maximumViewX, Math.round(v)));
    }
    entities() {
        return this.lemmings.filter((lemming) => lemming.alive);
    }
    select(x, y, walkersOnly = false, direction = 0) {
        return (
            this.entities()
                .filter(
                    (lemming) =>
                        Math.abs(lemming.x - this.view - x) <= 8 &&
                        y >= lemming.y - 14 &&
                        y <= lemming.y + 3 &&
                        (!walkersOnly || lemming.state === "walking") &&
                        (!direction || direction === lemming.direction),
                )
                .sort((a, b) =>
                    a.state === "walking" ? 1 : b.state === "walking" ? -1 : b.id - a.id,
                )[0] ?? null
        );
    }
    assign(lemming, skill = this.selectedSkill) {
        if (!lemming?.alive || this.paused || this.ended || !this.skills[skill]) return false;
        const name = SKILLS[skill];
        if (name === "Climber" || name === "Floater") {
            const ability = name === "Climber" ? "climber" : "floater";
            if (lemming[ability] || ["blocking", "splatting", "exploding"].includes(lemming.state))
                return false;
            lemming[ability] = true;
            if (
                name === "Climber" &&
                lemming.state === "shrugging" &&
                this.mechanics.climberCancelsShrug
            ) {
                // Lemmings clears the gesture flag but retains its sprite and animation phase.
                // Xmas 1991 and Oh No! preserve the gesture flag when granting this ability.
                lemming.state = "walking";
                lemming.animationState = "shrugging";
            }
        } else if (name === "Bomber") {
            if (
                lemming.bombTicks !== null ||
                ["splatting", "exploding", "ohno", "frying"].includes(lemming.state)
            )
                return false;
            lemming.bombTicks = RULES.bombCountdownTicks;
        } else {
            if (!WORKING_STATES[name]?.includes(lemming.state)) return false;
            if (name === "Blocker") {
                if (!this.interactions.placeBlocker(lemming)) return false;
                lemming.transition("blocking", this);
            } else {
                const body = this.interactions.at(lemming.x, lemming.y).type;
                const ahead = this.interactions.at(
                    Math.floor(lemming.x / 4) * 4 + lemming.direction * 8,
                    Math.floor(lemming.y / 4) * 4 - 8,
                ).type;
                // DOS checks the current sprite's top before changing to the builder sprite.
                if (name === "Builder" && lemming.y + ANIMATION[lemming.state].offsetY <= -6)
                    return false;
                if (["Digger", "Miner"].includes(name) && body === Trigger.STEEL) return false;
                if (
                    ["Basher", "Miner"].includes(name) &&
                    (ahead === Trigger.STEEL ||
                        (ahead === Trigger.ONE_WAY_LEFT && lemming.direction > 0) ||
                        (ahead === Trigger.ONE_WAY_RIGHT && lemming.direction < 0))
                ) {
                    if (ahead === Trigger.STEEL) this.audio.effect("steel");
                    return false;
                }
                lemming.transition(
                    { Builder: "building", Basher: "bashing", Miner: "mining", Digger: "digging" }[
                        name
                    ],
                    this,
                );
                if (name === "Miner") lemming.y++;
            }
        }
        this.skills[skill]--;
        this.audio.effect("assign");
        return true;
    }
    changeRate(delta) {
        if (!this.paused)
            this.releaseRate = Math.max(this.level.rate, Math.min(99, this.releaseRate + delta));
    }
    selectSkill(skill) {
        this.selectedSkill = skill;
        this.audio.effect("select-skill");
    }
    nuke() {
        if (this.paused || this.ended) return;
        this.nuking = true;
        this.releaseTarget = this.released;
    }
    interact(lemming) {
        if (lemming.y >= 160) return;
        const cell = this.interactions.at(lemming.x, lemming.y);
        switch (cell.type) {
            case Trigger.EXIT:
                if (lemming.state !== "falling") {
                    lemming.transition("exiting", this);
                    this.audio.effect("exit");
                }
                break;
            case Trigger.TURN_LEFT:
                if (lemming.direction !== -1) lemming.direction = -1;
                break;
            case Trigger.TURN_RIGHT:
                if (lemming.direction !== 1) lemming.direction = 1;
                break;
            case Trigger.TRAP:
                if (this.objects[cell.owner]?.activate()) {
                    lemming.remove(this);
                    this.audio.effect(this.objects[cell.owner].graphic.soundId);
                }
                break;
            case Trigger.WATER:
                if (lemming.state !== "drowning") {
                    lemming.transition("drowning", this);
                    this.audio.effect("water");
                }
                break;
            case Trigger.FIRE:
                if (lemming.state !== "frying") {
                    lemming.transition("frying", this);
                    this.audio.effect("fire");
                }
                break;
        }
    }
    tick() {
        if (this.ended || this.paused) return;
        this.tickCount++;
        if (this.tickCount === 15) this.audio.effect("letsgo");
        if (this.tickCount === RULES.entranceOpeningTick) {
            this.entrancesOpen = true;
            this.audio.effect("entrance");
        }
        if (this.entrancesOpen && --this.spawnCountdown === 0) {
            this.spawnCountdown = releaseInterval(this.releaseRate);
            if (this.released < this.releaseTarget) {
                const point = this.spawnPoints[this.released % 4];
                this.lemmings.push(new Lemming(this.released, point.x, point.y));
            }
        }
        for (const lemming of this.lemmings) updateLemming(lemming, this);
        for (const o of this.objects) o.tick(this.entrancesOpen);
        if (this.nuking && this.nukeIndex < this.released) {
            while (this.nukeIndex < this.released) {
                const lemming = this.lemmings[this.nukeIndex++];
                if (!lemming.alive) continue;
                if (
                    lemming.bombTicks === null &&
                    !["splatting", "exploding"].includes(lemming.state)
                )
                    lemming.bombTicks = RULES.bombCountdownTicks;
                break;
            }
        }
        if (--this.secondCountdown === 0) {
            this.remaining = Math.max(0, this.remaining - 1);
            this.secondCountdown = RULES.ticksPerDisplayedSecond;
        }
        if (
            this.remaining === 0 ||
            (this.released === this.releaseTarget &&
                this.active === 0 &&
                this.tickCount >= RULES.entranceOpeningTick)
        ) {
            this.ended = true;
            this.audio.stop();
        }
    }
}
