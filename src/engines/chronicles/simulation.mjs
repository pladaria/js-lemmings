import { ChroniclesObjectContacts } from "./object-contacts.mjs";
import { ChroniclesLevelEnding, LevelEndPhase } from "./ending.mjs";
import { ChroniclesScene } from "./scene.mjs";
import { ChroniclesClock } from "./clock.mjs";
import { ChroniclesRelease, createReleasedLemming } from "./release.mjs";
import { ChroniclesPopulation } from "./population.mjs";
import { ChroniclesToolSelection } from "./tool-selection.mjs";
import { ChroniclesCreature } from "./creature.mjs";
import { ChroniclesMotionEffects } from "./motion-effects.mjs";
import { ChroniclesProjectiles } from "./projectiles.mjs";
import { CreatureKind } from "./creature-states.mjs";
import { WorldMarkerKind } from "./markers.mjs";
import { LemmingState } from "./lemming-states.mjs";
import { ProjectileSound } from "./audio/cues.mjs";
import {
    markActorForRemoval,
    removeActorsInBlast,
    dismissCreaturesInBlast,
    hitCreatureWithHadoken,
} from "./damage.mjs";

const BASE_ACTIVE_CAPACITY = 10;
const NUKE_COUNTDOWN = 61;
const IMMEDIATE_NUKE_COUNTDOWN = 2;
const NUKED_INTEREST = 255;
const freeSlot = (actors) => {
    let id = 1;
    while (actors.some((actor) => actor.id === id)) id++;
    return id;
};

/** A native level simulation; browser presentation and input own no physics state. */
export class ChroniclesSimulation {
    constructor(
        level,
        common,
        {
            population = 20,
            creatures = true,
            learner = false,
            endingEnabled = true,
            endingInhibited = false,
        } = {},
    ) {
        this.level = level;
        this.scene = new ChroniclesScene(level);
        this.collisions = this.scene.collisions;
        this.objectContacts = new ChroniclesObjectContacts(
            this.collisions,
            this.scene.interactiveObjects,
            (id) => this.playEffect(id),
        );
        this.inventory = this.scene.inventory;
        this.regionUpdates = this.scene.regionUpdates;
        this.motions = common.motions;
        this.creatureMotions = common.creatureMotions;
        this.lemmingStyle = level.lemmingStyle;
        this.brickBlocks = level.tribe.brickBlocks;
        this.capacity = BASE_ACTIVE_CAPACITY + level.extraLemmings;
        this.population = new ChroniclesPopulation(population, this.capacity);
        this.release = new ChroniclesRelease(level);
        this.clock = new ChroniclesClock(level.timeLimit);
        this.ending = new ChroniclesLevelEnding();
        this.endingEnabled = endingEnabled;
        this.endingInhibited = endingInhibited;
        this.toolSelection = new ChroniclesToolSelection();
        this.lemmings = [];
        this.creatures = [];
        this.motionEffects = new ChroniclesMotionEffects();
        this.projectiles = new ChroniclesProjectiles();
        this.creaturesEnabled = creatures;
        this.learner = learner;
        this.gravity = true;
        this.paused = this.suspended = false;
        this.nukeCountdown = 0;
        this.ticks = 0;
        this.queuedSound = null;
        this.audioEvents = [];
        this.pendingMusicStop = false;
        for (const marker of this.scene.markers) {
            if (marker.kind === WorldMarkerKind.ENTRANCE) this.release.addEntrance(marker);
            else if (marker.kind === WorldMarkerKind.LEMMING)
                this.spawnLemming(marker.x, marker.y, marker.direction, true);
            else this.spawnCreature(marker);
        }
    }

    get finished() {
        return this.ending.phase === LevelEndPhase.COMPLETE;
    }

    checkEnding() {
        const result = this.ending.check({
            population: this.population,
            nukeCountdown: this.nukeCountdown,
            expired: this.clock.expired,
            learner: this.learner,
            enabled: this.endingEnabled,
            inhibited: this.endingInhibited,
        });
        if (result) this.nukeCountdown = result.nukeCountdown;
        if (this.ending.stopMusic) {
            this.pendingMusicStop = true;
            this.ending.stopMusic = false;
        }
        return Boolean(result);
    }

    spawnLemming(x, y, direction, placed = false) {
        if (this.lemmings.length >= this.capacity) return null;
        const actor = createReleasedLemming(freeSlot(this.lemmings), x, y, direction, this.motions);
        actor.rescued = false;
        this.lemmings.push(actor);
        this.population.release({ placed });
        return actor;
    }

    spawnCreature({ x, y, direction, creatureKind }) {
        if (
            !creatureKind ||
            this.creatures.length >= this.level.enemyCount ||
            (!this.creaturesEnabled && creatureKind !== CreatureKind.BURROWER)
        )
            return null;
        const creature = new ChroniclesCreature(
            freeSlot(this.creatures),
            creatureKind,
            x,
            y,
            direction,
            this.creatureMotions,
        );
        this.creatures.push(creature);
        return creature;
    }

    /** b2b5 stores one pending cue; b895 flushes it before the next simulation update. */
    playEffect(id) {
        this.queuedSound = id;
    }

    contactSupport(x, y) {
        this.regionUpdates.contactSupport(x, y);
    }

    rewindClockMinute() {
        this.clock.rewindMinute();
    }

    addMotionEffect(x, y, clip, options = {}) {
        return this.motionEffects.add(x, y, clip, { behindActors: true, ...options });
    }

    fireHadoken(x, y, direction) {
        return this.projectiles.fireHadoken(x, y, direction);
    }

    plantBomb(x, y) {
        return this.projectiles.plantBomb(x, y);
    }

    throwGrenade(x, y, direction) {
        return this.projectiles.throwGrenade(x, y, direction);
    }

    /** Original 85ec clears enemy targets and destroys any held or reserved tool on cleanup. */
    removeActor(actor) {
        if (actor.pendingPickup) this.inventory.take(actor, actor.pendingPickup);
        actor.pendingPickup = null;
        if (actor.carriedTool) {
            actor.carriedTool.removed = true;
            actor.carriedTool.holder = actor.carriedTool.reservedBy = null;
            this.inventory.entries.delete(actor.carriedTool);
            actor.carriedTool = null;
        }
        if (this.toolSelection.actor === actor || this.toolSelection.pendingActor === actor)
            this.toolSelection = new ChroniclesToolSelection();
        for (const creature of this.creatures)
            if (creature.target === actor) creature.target = null;
        this.population.remove({
            nuking: this.nukeCountdown === 1,
            onEmpty: () => this.checkEnding(),
        });
        if (actor.rescued) this.population.rescue();
        this.lemmings.splice(this.lemmings.indexOf(actor), 1);
    }

    /** The input controller calls this after the original nuke confirmation. */
    startNuke() {
        if (!this.nukeCountdown)
            this.nukeCountdown = this.population.empty ? IMMEDIATE_NUKE_COUNTDOWN : NUKE_COUNTDOWN;
        else if (this.nukeCountdown > IMMEDIATE_NUKE_COUNTDOWN)
            this.nukeCountdown = IMMEDIATE_NUKE_COUNTDOWN;
        else return false;
        this.playEffect(5);
        this.pendingMusicStop = true;
        return true;
    }

    stepNuke() {
        if (this.nukeCountdown !== 1) {
            if ([40, 30, 20, 10].includes(--this.nukeCountdown))
                this.playEffect(ProjectileSound.FUSE);
            if (this.nukeCountdown === 1) this.checkEnding();
            return;
        }
        const actor = this.lemmings.find((candidate) => candidate.enemyInterest !== NUKED_INTEREST);
        if (actor) {
            actor.enemyInterest = NUKED_INTEREST;
            this.projectiles.explodeNow(actor.motion.x, actor.motion.y + 4, (id) =>
                this.playEffect(id),
            );
            markActorForRemoval(actor, this.regionUpdates);
        } else
            for (const candidate of this.lemmings) {
                if (candidate.state === LemmingState.DYING) continue;
                candidate.enemyInterest = NUKED_INTEREST;
                markActorForRemoval(candidate, this.regionUpdates);
            }
    }

    /** Resident gameplay order: clock/release, terrain, actors, creatures, effects, projectiles. */
    step({
        paused = this.paused,
        suspended = this.suspended,
        allowTimeout = true,
        input = null,
    } = {}) {
        if (this.finished) return [];
        this.audioEvents =
            this.queuedSound === null ? [] : [{ type: "sound", id: this.queuedSound }];
        this.queuedSound = null;
        if (this.pendingMusicStop) this.audioEvents.push({ type: "stop-music" });
        this.pendingMusicStop = false;
        this.ticks++;
        const wasFrozen = paused || suspended;
        const wasExpired = this.clock.expired;
        const clock = this.clock.step({
            paused: wasFrozen,
            learner: this.learner,
            allowTimeout: allowTimeout && this.endingEnabled && !this.endingInhibited,
        });
        if (clock.sound !== null) this.playEffect(clock.sound);
        if (clock.stopMusic) this.audioEvents.push({ type: "stop-music" });
        if (!wasExpired && this.clock.expired && !this.checkEnding()) {
            this.clock.expired = false;
            this.clock.elapsed = 0;
        }
        this.release.step((x, y, direction) => this.spawnLemming(x, y, direction), {
            stopped:
                wasFrozen ||
                this.population.stopped ||
                this.nukeCountdown === 1 ||
                this.ending.phase !== LevelEndPhase.PLAYING,
        });
        if (input) {
            input(this);
            paused = this.paused;
            suspended = this.suspended;
        }
        const frozen = paused || suspended;
        if (!frozen) {
            if (this.nukeCountdown) this.stepNuke();
            this.regionUpdates.step();
            for (const actor of [...this.lemmings]) {
                actor.update(this, this.motions);
                if (actor.removed) this.removeActor(actor);
            }
            for (const creature of this.creatures) creature.update(this, this.creatureMotions);
            this.creatures = this.creatures.filter((creature) => !creature.removed);
            this.motionEffects.step();
            this.projectiles.step(this.collisions, {
                sound: (id) => this.playEffect(id),
                regions: this.regionUpdates,
                hitCreature: (projectile) =>
                    hitCreatureWithHadoken(projectile, this.creatures, (id) => this.playEffect(id)),
                onExplosion: (projectile) => {
                    removeActorsInBlast(projectile, this.lemmings, this.regionUpdates);
                    dismissCreaturesInBlast(projectile, this.creatures);
                },
            });
        }
        for (const event of this.scene.advanceObjects({ paused, suspended })) {
            const sound = this.level.style.objectCues?.cue(event.effectSet, event.effectFrame);
            if (sound !== null && sound !== undefined) this.playEffect(sound);
        }
        this.inventory.stepGround(this.collisions, {
            gravity: this.gravity,
            paused,
            suspended,
            supportChanged: this.regionUpdates.supportChanged,
            playEffect: (id) => this.playEffect(id),
        });
        this.scene.redrawPickups();
        this.regionUpdates.supportChanged = false;
        this.ending.step(this.level.palette);
        return this.audioEvents;
    }
}
