import { LemmingState } from "./lemming-states.mjs";
import {
    ObjectGraphicFlags,
    METADATA_ONLY_GRAPHIC,
    CellFlags,
    CellAttributes,
    CollisionKind,
    CollisionPointMode,
} from "./map-flags.mjs";
import { TribesAudio } from "./audio.mjs";
import { TribesLemming, retainActionMomentum } from "./lemming.mjs";
import { TribesRandom } from "./random.mjs";
import { collectLemmingsUnderPointer } from "./selection.mjs";
import {
    buildStairs,
    fallLemming,
    recoverFromFall,
    shrugLemming,
    walkLemming,
} from "./states/ground.mjs";
import {
    bashHorizontally,
    digDown,
    mineDiagonally,
    fenceDiagonally,
    stompDown,
    scoopDiagonally,
    burnTerrain,
    laserTerrain,
    bashWithClub,
} from "./states/excavation.mjs";
import { diveLemming } from "./states/diving.mjs";
import { rollOnTerrain, moveRollingAirborne } from "./states/rolling.mjs";
import { vaultWithPole, presentPole, recoverFailedVault } from "./states/pole.mjs";
import { controlSuperLemming } from "./states/super.mjs";
import { operateRoper } from "./states/roper.mjs";
import { TribesRopes } from "./physics/ropes.mjs";
import { TribesChains, followChain } from "./physics/chains.mjs";
import {
    initializeTransport,
    catchTransport,
    updateTransport,
    travelSuction,
    travelGrabber,
} from "./states/transports.mjs";
import { walkMagneticSurface } from "./states/magnetic.mjs";
import { blastLemmings, detonateBomb } from "./physics/blast.mjs";
import { TribesProjectiles } from "./physics/projectiles.mjs";
import { TribesFill, pourFiller } from "./physics/fill.mjs";
import { aimBow, fireBazooka, fireMortar, throwProjectile } from "./states/weapons.mjs";
import { performAttractor, rebuildAttractors } from "./states/attractor.mjs";
import { plantLemming } from "./states/planting.mjs";
import {
    flyBalloon,
    flyCarpet,
    flyJetpack,
    flyIcarus,
    hangGlide,
    parachuteDown,
    twistTerrain,
    surfWater,
} from "./states/flight.mjs";
import { skateLemming, slideOnIce, turnOnIce } from "./states/ice.mjs";
import { shimmyLemming, shimmyToWall } from "./states/shimmy.mjs";
import { swimLemming, leaveWater, paddleKayak } from "./states/swimming.mjs";
import { slideDownWall, climbRock, releaseWall, hasVerticalTerrain } from "./states/walls.mjs";
import { climbWall, floatDown } from "./states/climbing.mjs";
import { buildPlatform, stackBricks } from "./states/construction.mjs";
import {
    jumpLemming,
    moveLaunchedLemming,
    runLemming,
    prepareHop,
    hopLemming,
} from "./states/airborne.mjs";
import { launchLemming } from "./physics/ballistics.mjs";
import { collideWithLauncher, collideWithTrampoline } from "./physics/launchers.mjs";
import {
    initializeInteractiveObjects,
    pressValveButton,
    enterTeleporter,
    teleportLemming,
    finishValvePress,
    collideWithSpring,
    updateSpring,
    updateFillOutlet,
} from "./physics/interactive-objects.mjs";
import {
    blockLemmings,
    climbOverLedge,
    drownLemming,
    explodeClassic,
    finishDeathAnimation,
    finishExitAnimation,
    leaveTightSpace,
} from "./states/special.mjs";

const STATE_HANDLERS = {
    [LemmingState.WALKING]: { id: 0, update: walkLemming },
    [LemmingState.JUMPING]: { id: 1, update: jumpLemming },
    [LemmingState.RUNNING]: { id: 2, update: runLemming },
    [LemmingState.FILLING]: { id: 3, update: pourFiller },
    [LemmingState.BALLOONING]: { id: 4, update: flyBalloon },
    [LemmingState.ARCHERY]: { id: 5, update: aimBow },
    [LemmingState.ATTRACTING]: { id: 6, update: performAttractor },
    [LemmingState.BOMBING]: { id: 7, update: detonateBomb },
    [LemmingState.SCOOPING]: { id: 8, update: scoopDiagonally },
    [LemmingState.HOPPING]: { id: 9, update: prepareHop },
    [LemmingState.SKATING]: { id: 10, update: skateLemming },
    [LemmingState.KAYAKING]: { id: 11, update: paddleKayak },
    [LemmingState.SWIMMING]: { id: 12, update: swimLemming },
    [LemmingState.ROLLING]: { id: 13, update: rollOnTerrain },
    [LemmingState.FLYING_CARPET]: { id: 14, update: flyCarpet },
    [LemmingState.CLUB_BASHING]: { id: 15, update: bashWithClub },
    [LemmingState.THROWING]: { id: 16, update: throwProjectile },
    [LemmingState.DIGGING]: { id: 17, update: digDown },
    [LemmingState.CLIMBING]: { id: 18, update: climbWall },
    [LemmingState.BUILDING]: { id: 19, update: buildStairs },
    [LemmingState.BASHING]: { id: 20, update: bashHorizontally },
    [LemmingState.MINING]: { id: 21, update: mineDiagonally },
    [LemmingState.FLOATING]: { id: 22, update: floatDown },
    [LemmingState.LASERING]: { id: 23, update: laserTerrain },
    [LemmingState.EXPLODING]: { id: 24, update: explodeClassic },
    [LemmingState.MAGNETIZING]: { id: 25, update: walkMagneticSurface },
    [LemmingState.BAZOOKA]: { id: 26, update: fireBazooka },
    [LemmingState.THROWING_SPEAR]: { id: 27, update: throwProjectile },
    [LemmingState.FENCING]: { id: 28, update: fenceDiagonally },
    [LemmingState.STOMPING]: { id: 29, update: stompDown },
    [LemmingState.SKIING]: { id: 30, update: rollOnTerrain },
    [LemmingState.STACKING]: { id: 31, update: stackBricks },
    [LemmingState.POLE_VAULTING]: { id: 32, update: vaultWithPole },
    [LemmingState.MORTAR]: { id: 33, update: fireMortar },
    [LemmingState.PLATFORMING]: { id: 34, update: buildPlatform },
    [LemmingState.DIVING]: { id: 35, update: diveLemming },
    [LemmingState.FLAME_THROWING]: { id: 36, update: burnTerrain },
    [LemmingState.SUPER_LEMMING]: { id: 37, update: controlSuperLemming },
    [LemmingState.SURFING]: { id: 38, update: surfWater },
    [LemmingState.PLANTING]: { id: 39, update: plantLemming },
    [LemmingState.PARACHUTING]: { id: 40, update: parachuteDown },
    [LemmingState.SLIDING]: { id: 41, update: slideDownWall },
    [LemmingState.ROCK_CLIMBING]: { id: 42, update: climbRock },
    [LemmingState.JETPACKING]: { id: 43, update: flyJetpack },
    [LemmingState.SHIMMYING]: { id: 44, update: shimmyLemming },
    [LemmingState.ROPING]: { id: 45, update: operateRoper },
    [LemmingState.TWISTING]: { id: 46, update: twistTerrain },
    [LemmingState.POURING_SAND]: { id: 47, update: pourFiller },
    [LemmingState.POURING_GLUE]: { id: 48, update: pourFiller },
    [LemmingState.FLYING_ICARUS]: { id: 49, update: flyIcarus },
    [LemmingState.HANG_GLIDING]: { id: 50, update: hangGlide },
    [LemmingState.BLOCKING]: { id: 51, update: blockLemmings },
    [LemmingState.DANCING]: { id: 53, update: danceAtAttractor },
    [LemmingState.FALLING]: { id: 64, update: fallLemming },
    [LemmingState.LAUNCHED]: { id: 65, update: moveLaunchedLemming },
    [LemmingState.STUNNED]: { id: 66, update: recoverFromFall },
    [LemmingState.HOLDING_CHAIN]: { id: 79, update: followChain },
    [LemmingState.EXITING]: { id: 80, update: finishExitAnimation },
    [LemmingState.SUCTION_TRANSPORT]: { id: 92, update: travelSuction },
    [LemmingState.DROWNING]: { id: 93, update: drownLemming },
    [LemmingState.SPLATTING]: { id: 94, update: finishDeathAnimation },
    [LemmingState.BURNING]: { id: 95, update: finishDeathAnimation },
    [LemmingState.STUCK]: { id: 107, update: leaveTightSpace },
    [LemmingState.FAILED_VAULT]: { id: 108, update: recoverFailedVault },
    [LemmingState.TURNING_ON_ICE]: { id: 109, update: turnOnIce },
    [LemmingState.GRABBED]: { id: 110, update: travelGrabber },
    [LemmingState.SLIDING_ON_ICE]: { id: 111, update: slideOnIce },
    [LemmingState.BUILDER_SHRUG]: { id: 123, update: shrugLemming },
    [LemmingState.PLATFORMER_SHRUG]: { id: 124, update: shrugLemming },
    [LemmingState.CLIMBING_OVER]: { id: 125, update: climbOverLedge },
    [LemmingState.TELEPORTING]: { id: 129, update: teleportLemming },
    [LemmingState.PRESSING_VALVE]: { id: 130, update: finishValvePress },
    [LemmingState.LEAVING_WATER]: { id: 131, update: leaveWater },
    [LemmingState.RELEASING_WALL]: { id: 132, update: releaseWall },
    [LemmingState.SHIMMY_TO_WALL]: { id: 133, update: shimmyToWall },
    [LemmingState.HOP_AIRBORNE]: { id: 134, update: hopLemming },
    [LemmingState.SKI_AIRBORNE]: { id: 135, update: moveRollingAirborne },
    [LemmingState.ROLLER_AIRBORNE]: { id: 136, update: moveRollingAirborne },
    [LemmingState.TRAP_CAUGHT]: {
        id: 137,
        update: (simulation, lemming) => simulation.remove(lemming),
    },
    [LemmingState.SPRING_CAUGHT]: { id: 138, update: finishDeathAnimation },
};

const SKILLS = new Map([
    [0, LemmingState.WALKING],
    [1, LemmingState.JUMPING],
    [2, LemmingState.RUNNING],
    [3, LemmingState.FILLING],
    [4, LemmingState.BALLOONING],
    [5, LemmingState.ARCHERY],
    [6, LemmingState.ATTRACTING],
    [7, LemmingState.BOMBING],
    [8, LemmingState.SCOOPING],
    [9, LemmingState.HOPPING],
    [10, LemmingState.SKATING],
    [11, LemmingState.KAYAKING],
    [12, LemmingState.SWIMMING],
    [13, LemmingState.ROLLING],
    [14, LemmingState.FLYING_CARPET],
    [15, LemmingState.CLUB_BASHING],
    [16, LemmingState.THROWING],
    [17, LemmingState.DIGGING],
    [18, LemmingState.CLIMBING],
    [19, LemmingState.BUILDING],
    [20, LemmingState.BASHING],
    [21, LemmingState.MINING],
    [22, LemmingState.FLOATING],
    [23, LemmingState.LASERING],
    [24, LemmingState.EXPLODING],
    [25, LemmingState.MAGNETIZING],
    [26, LemmingState.BAZOOKA],
    [27, LemmingState.THROWING_SPEAR],
    [28, LemmingState.FENCING],
    [29, LemmingState.STOMPING],
    [30, LemmingState.SKIING],
    [31, LemmingState.STACKING],
    [32, LemmingState.POLE_VAULTING],
    [33, LemmingState.MORTAR],
    [34, LemmingState.PLATFORMING],
    [35, LemmingState.DIVING],
    [36, LemmingState.FLAME_THROWING],
    [37, LemmingState.SUPER_LEMMING],
    [38, LemmingState.SURFING],
    [39, LemmingState.PLANTING],
    [40, LemmingState.PARACHUTING],
    [41, LemmingState.SLIDING],
    [42, LemmingState.ROCK_CLIMBING],
    [43, LemmingState.JETPACKING],
    [44, LemmingState.SHIMMYING],
    [45, LemmingState.ROPING],
    [46, LemmingState.TWISTING],
    [47, LemmingState.POURING_SAND],
    [48, LemmingState.POURING_GLUE],
    [49, LemmingState.FLYING_ICARUS],
    [50, LemmingState.HANG_GLIDING],
    [51, LemmingState.BLOCKING],
]);

/** An explicit analysis gap must never become an approximate or silently idle state. */
export class UnportedTribesBehavior extends Error {
    constructor(behavior) {
        super(`Tribes behavior has not been ported: ${behavior}`);
        this.name = "UnportedTribesBehavior";
    }
}

/** PROCESS:ba4c reads little-endian permission words in reverse skill-group order. */
export function stateAllowsSkill(tables, state, skill) {
    if (!Number.isInteger(skill) || skill < 0 || skill >= 52) return false;
    const bytes = tables.stateSkillPermissions[state];
    if (!bytes) return false;
    const offset = 6 - Math.floor(skill / 16) * 2;
    return ((bytes[offset] | (bytes[offset + 1] << 8)) & (1 << (skill & 15))) !== 0;
}

/** PROCESS:0823. The flag selects an exact point or an inclusive two/four-pixel tolerance. */
export function matchesCollisionPoint(cell, x, y) {
    const mode = (cell.flags & CellFlags.POINT_MODE_MASK) >> CellFlags.POINT_MODE_SHIFT;
    if (mode === CollisionPointMode.WHOLE_CELL) return true;
    const targetX =
        (cell.attributes >> CellAttributes.POINT_X_SHIFT) |
        ((cell.flags & CellFlags.POINT_X_HIGH_BIT) << 3);
    const targetY = (cell.flags & CellFlags.POINT_Y_MASK) >> CellFlags.POINT_Y_SHIFT;
    const radius =
        mode === CollisionPointMode.EXACT ? 0 : mode === CollisionPointMode.RADIUS_2 ? 2 : 4;
    return Math.abs((x & 15) - targetX) <= radius && Math.abs((y & 7) - targetY) <= radius;
}

/** Native simulation updates. Presentation clocks and browser events are owned by the game. */
export class TribesSimulation {
    constructor(world, { tables, population = 60, audio = new TribesAudio(), random } = {}) {
        if (!tables?.stateVisuals) throw new TypeError("Tribes simulation tables are required");
        if (!Number.isInteger(population) || population < 0 || population > 60)
            throw new RangeError("Invalid Tribes entry population");
        this.world = world;
        this.tables = tables;
        this.population = population;
        this.audio = audio;
        this.random = random ?? new TribesRandom(tables.randomSeed);
        this.restart();
    }

    get terrain() {
        return this.world.terrain;
    }
    get classic() {
        return this.world.level.style === 0;
    }

    restart() {
        this.world.restart();
        this.lemmings = [];
        this.saved = 0;
        this.inactive = 0;
        this.ticks = 0;
        this.ended = false;
        this.paused = false;
        this.nuking = false;
        this.nextToNuke = 0;
        this.fan = { x: 0, y: 0, strength: 0 };
        this.effects = [];
        this.splashes = Array.from({ length: 6 }, () => ({ active: false, frame: 0 }));
        this.laserOwner = null;
        this.projectiles = new TribesProjectiles(this);
        this.ropes = new TribesRopes(this);
        this.fill = new TribesFill(this);
        this.archerAvailable = true;
        this.roperAvailable = true;
        this.pointer = { x: 0, y: 0, leftPressed: false };
        this.skipIceCollision = false;
        this.releaseTicksLeft = this.world.level.releaseDelay;
        this.entrances = this.world.objects.filter((object) => object.type === 2);
        this.entranceDelay = 20;
        this.entrancesOpen = this.entrances.length === 0;
        this.nextEntrance = 0;
        this.blockerGrid = new Uint8Array(328 * 48);
        const { bounds } = this.world.level;
        this.limits = {
            left: bounds.left + 16,
            right: bounds.right + 336,
            top: bounds.top + 16,
            bottom: bounds.bottom + 184,
        };
        // DrawPlaneMask starts at top+16 and covers bottom+160-top scanlines.
        this.terrain.solid.fill(0, 0, (bounds.top + 16) * this.terrain.width);
        this.terrain.solid.fill(0, (bounds.bottom + 176) * this.terrain.width);
        for (const entrance of this.entrances) entrance.parts[0].frame = 0;
        // L2:3d89 resets traps, while continuous launchers retain their configured enabled state.
        for (const object of this.world.objects)
            object.triggered =
                object.type === 10 || (object.type !== 9 && object.parameters[0] !== 0);
        initializeInteractiveObjects(this);
        this.chains = new TribesChains(this);
        for (const object of this.world.objects)
            if (object.type === 1 || object.type === 7) initializeTransport(object);
    }

    /** L2:03ea. Pause still visits objects; fast-forward runs three simulation steps. */
    update({
        paused = false,
        fastForward = false,
        beforePresentation = null,
        continueAfterEnd = false,
    } = {}) {
        if (this.ended && !continueAfterEnd) return;
        this.paused = paused;
        this.effects = [];
        const steps = fastForward ? 3 : 1;
        this.updateCollisionObjects();
        if (!paused) {
            for (let step = 0; step < steps; step++) {
                if (step > 0) this.updateCollisionObjects();
                this.releaseLemming();
                this.chains.update();
                this.fill.update();
                this.processLemmings();
                this.world.tickCountdown();
                this.ticks++;
            }
        }
        const presentation = beforePresentation?.();
        if (presentation) {
            paused = presentation.paused;
            fastForward = presentation.fastForward;
        }
        this.paused = paused;
        const presentationSteps = fastForward ? 3 : 1;
        this.advanceAutomaticObjects(paused ? 0 : presentationSteps);
        this.fill.finishPresentation();
        if (!paused) this.advanceBombTimers(presentationSteps);
        for (const lemming of this.lemmings) if (lemming.active) presentPole(this, lemming);
        for (const splash of this.splashes) {
            splash.visible = splash.active;
            splash.displayFrame = splash.frame;
            if (splash.active && !paused && ++splash.frame > 8) splash.active = false;
        }
        // TotalIn is counted before DrawLemmSprites can remove a timed bomber.
        this.ended =
            this.world.timeSeconds === 0 ||
            ((this.nuking ||
                (this.lemmings.length > 0 && this.lemmings.length === this.population)) &&
                this.lemmings.length === this.inactive);
    }

    releaseLemming() {
        if (!this.entrancesOpen) {
            if (this.entranceDelay > 0) {
                if (this.entranceDelay === 15) this.audio.playEffect(12);
                this.entranceDelay--;
                return;
            }
            const setting = this.tables.entrances[this.world.level.style];
            for (const entrance of this.entrances) {
                const part = entrance.parts[0];
                // PROCESS:0128 requests a block redraw and updates the stored background.
                part.graphic |= ObjectGraphicFlags.UPDATE_BACKGROUND | ObjectGraphicFlags.REDRAW;
                if (part.frame === 0) this.audio.playEffect(8);
                if (++part.frame === setting.frames) {
                    part.frame--;
                    part.graphic &= ~ObjectGraphicFlags.UPDATE_BACKGROUND;
                    if (!this.entrancesOpen) this.audio.playTune(setting.tune);
                    this.entrancesOpen = true;
                }
            }
            return;
        }
        if (this.nuking || --this.releaseTicksLeft !== 0) return;
        this.releaseTicksLeft = this.world.level.releaseDelay;
        if (this.lemmings.length === this.population) return;
        const entrance = this.entrances[this.nextEntrance];
        this.nextEntrance = (this.nextEntrance + 1) % (this.entrances.length || 1);
        const setting = this.tables.entrances[this.world.level.style];
        const part = entrance?.parts[0];
        this.spawn(part ? part.x + setting.x : 50, part ? part.y + setting.y : 50);
    }

    spawn(x, y, direction = 1) {
        const lemming = new TribesLemming(this.lemmings.length, x, y, direction);
        this.lemmings.push(lemming);
        this.enter(lemming, LemmingState.FALLING);
        return lemming;
    }

    processLemmings() {
        this.inactive = 0;
        for (const lemming of this.lemmings) {
            if (lemming.active) {
                const state = STATE_HANDLERS[lemming.state];
                if (!state) throw new UnportedTribesBehavior(`state ${lemming.state}`);
                state.update(this, lemming);
                this.checkCollisions(lemming);
            }
            if (!lemming.active) this.inactive++;
        }
        this.projectiles.update();
        this.ropes.update();
        this.popBalloonsWithProjectiles();
        if (this.nuking) {
            while (this.nextToNuke < this.lemmings.length) {
                const lemming = this.lemmings[this.nextToNuke++];
                if (!lemming.active) continue;
                this.armBomb(lemming);
                break;
            }
        }
    }

    enter(lemming, name, { assigning = false, object = null, sprite = null } = {}) {
        if (name === LemmingState.WALKING && lemming.abilities.runner) name = LemmingState.RUNNING;
        const previous = lemming.state;
        if (name === LemmingState.KAYAKING && this.pureCollision(lemming.x, lemming.y) !== "water")
            return false;
        if (name === LemmingState.LASERING && this.laserOwner !== null) return false;
        if (name === LemmingState.ARCHERY && !this.archerAvailable) return false;
        if (name === LemmingState.ROPING && !this.roperAvailable) return false;
        if (name === LemmingState.SHIMMY_TO_WALL) {
            const free = [0, 1, 2, 3, 4].find(
                (step) => !this.terrain.has(lemming.x + step * lemming.direction, lemming.y - 9),
            );
            if (free === undefined) {
                lemming.y--;
                return this.enter(lemming, LemmingState.RELEASING_WALL);
            }
            lemming.x += (free - 1) * lemming.direction;
        } else if (
            name === LemmingState.SHIMMYING &&
            previous !== LemmingState.RELEASING_WALL &&
            hasVerticalTerrain(this.terrain, lemming.x, lemming.y - 1, 10)
        )
            return false;
        if (
            previous === LemmingState.MAGNETIZING &&
            lemming.animation.frame > 7 &&
            ![LemmingState.DROWNING, LemmingState.EXPLODING, LemmingState.SPRING_CAUGHT].includes(
                name,
            )
        )
            return false;
        if (name === LemmingState.ROCK_CLIMBING) {
            if (hasVerticalTerrain(this.terrain, lemming.x - lemming.direction, lemming.y - 1, 6)) {
                lemming.x -= lemming.direction;
                lemming.direction = -lemming.direction;
                return false;
            }
        } else if (name === LemmingState.RELEASING_WALL) {
            if (
                this.terrain.has(lemming.x, lemming.y) ||
                this.terrain.has(lemming.x, lemming.y + 1)
            ) {
                if (this.terrain.has(lemming.x, lemming.y)) lemming.y--;
                else lemming.y++;
                lemming.direction = -lemming.direction;
                return this.enter(lemming, LemmingState.WALKING);
            }
        }
        if (name === LemmingState.HOPPING && previous !== LemmingState.HOP_AIRBORNE) {
            if (this.jumpIsObstructed(lemming)) return false;
            name = LemmingState.HOP_AIRBORNE;
        }
        const state = STATE_HANDLERS[name];
        if (!state) throw new UnportedTribesBehavior(`state ${name}`);
        let heldProjectile;
        let fillSystem;
        if (
            [LemmingState.FILLING, LemmingState.POURING_SAND, LemmingState.POURING_GLUE].includes(
                name,
            )
        ) {
            fillSystem = this.fill.reserve(
                name === LemmingState.FILLING ? 0 : name === LemmingState.POURING_SAND ? 1 : 2,
                lemming.direction,
            );
            if (!fillSystem) return false;
        }
        if (name === LemmingState.THROWING || name === LemmingState.THROWING_SPEAR) {
            heldProjectile = this.projectiles.reserve(
                name === LemmingState.THROWING ? "throw" : "spear",
            );
            if (!heldProjectile) return false;
            if (name === LemmingState.THROWING) heldProjectile.heading = 0;
        }
        if (name === LemmingState.SUPER_LEMMING) {
            if (
                this.projectiles.slots.some(
                    (entry) => entry.kind === "super" && entry.phase !== "inactive",
                )
            )
                return false;
            const controller = this.projectiles.reserve("super");
            if (!controller) return false;
            Object.assign(controller, {
                mode: "opening",
                heading: 0,
                tip: { x: lemming.x, y: lemming.y },
            });
            lemming.superLemming.controller = controller;
            this.audio.playEffect(41);
        }
        retainActionMomentum(lemming);
        if (name === LemmingState.JUMPING) {
            // PROCESS:7eaa checks all ten pixels above the feet before applying an impulse.
            if (this.jumpIsObstructed(lemming)) return this.enter(lemming, LemmingState.LAUNCHED);
            if (previous === LemmingState.STACKING) lemming.y--;
            lemming.y--;
            lemming.jump.pose = -1;
            const speed = lemming.abilities.runner ? 4 : 3;
            launchLemming(lemming, speed * lemming.direction, -speed, this.tables.gravityDelays);
            this.audio.playEffect(49);
        } else if (name === LemmingState.DIVING) {
            lemming.diving.pose = 0;
            lemming.x += 3 * lemming.direction;
            const speed = lemming.abilities.runner ? 3 : 2;
            launchLemming(lemming, speed * lemming.direction, -speed, this.tables.gravityDelays);
        } else if (name === LemmingState.SHIMMYING && previous !== LemmingState.RELEASING_WALL) {
            if (previous === LemmingState.STACKING) lemming.y--;
            lemming.y--;
            lemming.shimmy.pose = -1;
            const speed = lemming.abilities.runner ? 4 : 3;
            launchLemming(lemming, speed * lemming.direction, -speed, this.tables.gravityDelays);
        } else if (name === LemmingState.HOP_AIRBORNE) {
            lemming.hop.pose = -1;
            const probeY = lemming.y - (assigning ? 0 : 1);
            if (this.terrain.has(lemming.x + lemming.direction, probeY))
                lemming.x -= lemming.direction;
            launchLemming(lemming, lemming.direction * 2, -3, this.tables.gravityDelays);
        }
        if (name === LemmingState.SUCTION_TRANSPORT || name === LemmingState.GRABBED)
            lemming.direction = name === LemmingState.GRABBED ? -1 : 1;
        lemming.state = name;
        lemming.stateId = state.id;
        lemming.attachment = null;
        let visualId = state.id;
        if (name === LemmingState.EXITING) visualId += this.world.level.style;
        if (name === LemmingState.DANCING) visualId = 66 + this.world.level.style;
        if (name === LemmingState.ATTRACTING && !this.classic)
            visualId = 95 + this.world.level.style;
        const keepAnimation =
            name === LemmingState.TRAP_CAUGHT ||
            name === LemmingState.ROLLER_AIRBORNE ||
            name === LemmingState.SKI_AIRBORNE ||
            (name === LemmingState.ROLLING && previous === LemmingState.ROLLER_AIRBORNE) ||
            (name === LemmingState.EXPLODING && lemming.fall.distance !== 0);
        if (!keepAnimation) this.setAnimation(lemming, visualId);
        if (name === LemmingState.SUCTION_TRANSPORT || name === LemmingState.GRABBED) {
            lemming.direction = name === LemmingState.GRABBED ? -1 : 1;
            lemming.interaction.object = object;
        }
        if (name === LemmingState.ROPING) {
            this.roperAvailable = false;
            Object.assign(lemming.roper, {
                mode: "opening",
                attemptsLeft: 6,
                firedDirection: lemming.direction,
            });
        }
        if (name === LemmingState.POLE_VAULTING) {
            lemming.pole.phase = 0;
            lemming.pole.blocked = false;
            lemming.pole.contactedPixels = 0;
        } else if (name === LemmingState.FAILED_VAULT) {
            launchLemming(lemming, 2 * lemming.direction, -4, this.tables.gravityDelays);
        }
        if (name === LemmingState.ROLLING || name === LemmingState.SKIING) {
            const rolling = lemming.rolling;
            const landing =
                previous ===
                (name === LemmingState.ROLLING
                    ? LemmingState.ROLLER_AIRBORNE
                    : LemmingState.SKI_AIRBORNE);
            rolling.normalized = false;
            if (!landing) {
                rolling.vx = (name === LemmingState.ROLLING ? 64 : 32) * lemming.direction;
                rolling.vy = 0;
                rolling.lean = 0;
                rolling.slopes.fill(0);
            } else if (name === LemmingState.ROLLING) rolling.slopes.fill(0);
        } else if (name === LemmingState.ROLLER_AIRBORNE || name === LemmingState.SKI_AIRBORNE) {
            lemming.rolling.normalized = false;
            launchLemming(
                lemming,
                Math.max(-5, Math.min(5, lemming.motion.vx)),
                Math.max(-5, Math.min(5, lemming.motion.vy)),
                this.tables.gravityDelays,
            );
        }
        if (name === LemmingState.KAYAKING) {
            lemming.y &= ~7;
            lemming.kayak.closing = false;
        } else if (name === LemmingState.SURFING) {
            lemming.flight.vx = lemming.flight.vy = 0;
            lemming.surfing.idleTicksLeft = 45;
            this.audio.playEffect(50);
        }
        if (name === LemmingState.ATTRACTING) {
            if (this.classic) {
                const { animation } = lemming;
                this.setAnimation(lemming, 0);
                animation.sprite = 95;
                animation.height = this.tables.stateVisuals[6].height;
            } else this.audio.playEffect(this.tables.attractorTunes[this.world.level.style - 1]);
        }
        if (fillSystem) lemming.filling.system = fillSystem;
        if (name === LemmingState.ARCHERY) {
            this.archerAvailable = false;
            Object.assign(lemming.archer, { phase: "opening", recoveryTicks: 10, attemptsLeft: 6 });
        }
        if (heldProjectile) {
            Object.assign(lemming.weapon, {
                projectile: heldProjectile,
                running: lemming.abilities.runner,
                loopsLeft: 3,
            });
            if (lemming.weapon.running)
                Object.assign(lemming.animation, {
                    offsetX: -7,
                    offsetY: name === LemmingState.THROWING ? -10 : -9,
                    height: name === LemmingState.THROWING ? 10 : 9,
                    directionFrames: 40,
                    frame: 20,
                });
        } else if (name === LemmingState.MORTAR) lemming.weapon.motion = 1;
        if (name === LemmingState.MAGNETIZING) {
            lemming.magnetic.orientation = 0;
            lemming.magnetic.stuckTicks = 0;
        }
        if (previous === LemmingState.LASERING) this.laserOwner = null;
        if (name === LemmingState.LASERING) {
            this.laserOwner = lemming;
            lemming.laser.cycle = 0;
            lemming.laser.previousLength = -1;
        } else if (name === LemmingState.FLAME_THROWING) lemming.flame.cycle = 0;
        if (
            [
                LemmingState.BALLOONING,
                LemmingState.FLYING_CARPET,
                LemmingState.JETPACKING,
                LemmingState.TWISTING,
                LemmingState.FLYING_ICARUS,
                LemmingState.PARACHUTING,
                LemmingState.HANG_GLIDING,
            ].includes(name)
        ) {
            Object.assign(lemming.flight, { vx: 0, vy: 0, angle: 0 });
            if (name === LemmingState.FLYING_ICARUS) lemming.flight.liftTicks = 8;
            else if (name === LemmingState.JETPACKING) {
                lemming.flight.fuel = 150;
                lemming.flight.cycle = 0;
            } else if (name === LemmingState.PARACHUTING) {
                lemming.abilities.parachuter = true;
                lemming.flight.vx = 2000 * lemming.direction;
                lemming.attachment = {
                    bank: "internal",
                    sprite: 19,
                    frame: 0,
                    x: lemming.x - 8,
                    y: lemming.y - 17,
                };
            } else if (name === LemmingState.HANG_GLIDING) {
                lemming.flight.vx = 256 * lemming.direction;
                lemming.flight.vy = -1500;
            }
        }
        if (name === LemmingState.WALKING) {
            lemming.fall.distance = 0;
            lemming.walking.turnedLastTick = false;
            lemming.animation.width = 8;
            lemming.animation.frame = ((lemming.x - 2) & 7) | (lemming.direction < 0 ? 8 : 0);
        } else if (name === LemmingState.RUNNING) lemming.walking.turnedLastTick = false;
        else if (name === LemmingState.FALLING) lemming.fall.distance = 0;
        else if (name === LemmingState.BUILDING || name === LemmingState.STACKING) {
            lemming.building.bricksLeft = 12;
            if (name === LemmingState.STACKING && lemming.direction < 0) {
                lemming.animation.frame = 16;
                lemming.animation.offsetX = -8;
            }
        } else if (name === LemmingState.PLATFORMING) {
            lemming.building.bricksLeft = previous === LemmingState.PLATFORMER_SHRUG ? 12 : 11;
            if (previous === LemmingState.PLATFORMER_SHRUG) {
                lemming.animation.frame = 21;
                lemming.animation.offsetX = lemming.direction < 0 ? -6 : -9;
            }
        } else if (name === LemmingState.FLOATING) {
            lemming.abilities.floater = true;
            lemming.fall.cycle = 0;
        } else if (name === LemmingState.CLIMBING) lemming.abilities.climber = true;
        else if (name === LemmingState.ROCK_CLIMBING) lemming.wall.previousStep = 0;
        else if (
            name === LemmingState.SLIDING &&
            [LemmingState.JUMPING, LemmingState.HOP_AIRBORNE, LemmingState.SHIMMYING].includes(
                previous,
            )
        ) {
            lemming.x -= lemming.direction;
            lemming.direction = -lemming.direction;
            Object.assign(lemming.animation, {
                height: 9,
                offsetY: -9,
                offsetX: lemming.direction > 0 ? -6 : -9,
                frame: 9,
                directionFrames: 12,
            });
        } else if (name === LemmingState.SWIMMING) {
            lemming.y &= ~7;
            lemming.abilities.swimmer = true;
        } else if (name === LemmingState.LEAVING_WATER && lemming.swimming.shortExit) {
            Object.assign(lemming.animation, {
                height: 11,
                offsetY: -11,
                offsetX: lemming.direction > 0 ? -8 : -7,
                frame: 0,
                directionFrames: 13,
            });
        } else if (name === LemmingState.RELEASING_WALL) lemming.wall.releaseLoops = 2;
        else if (name === LemmingState.SHIMMYING && previous === LemmingState.RELEASING_WALL) {
            lemming.direction = -lemming.direction;
            Object.assign(lemming.animation, {
                height: 13,
                offsetY: -9,
                offsetX: lemming.direction > 0 ? -8 : -7,
                frame: 15,
                directionFrames: 25,
            });
            lemming.shimmy.anchorX = lemming.x;
            lemming.shimmy.anchorY = lemming.y - 10;
        } else if (name === LemmingState.SKATING) {
            lemming.y &= ~7;
            lemming.ice.cycle = -1;
        } else if (name === LemmingState.SLIDING_ON_ICE) {
            lemming.y &= ~7;
            if (previous !== LemmingState.TURNING_ON_ICE)
                lemming.ice.entryDirection = lemming.direction;
            lemming.ice.loopsLeft = 2;
        } else if (name === LemmingState.TURNING_ON_ICE) {
            lemming.y &= ~7;
            lemming.ice.loopsLeft = 6;
        } else if (name === LemmingState.TELEPORTING) {
            Object.assign(lemming.teleport, {
                destination: object,
                arriving: false,
                previousState: previous,
            });
        } else if (name === LemmingState.PRESSING_VALVE) lemming.interaction.object = object;
        else if (name === LemmingState.SPRING_CAUGHT) {
            const frames = this.world.common.lemmings.get(sprite);
            if (!frames?.length) throw new RangeError(`Missing spring animation ${sprite}`);
            const height = frames[0].y + frames[1].y;
            Object.assign(lemming.animation, {
                sprite,
                height,
                offsetY: -height,
                offsetX: -8,
                frame: 0,
                directionFrames: 0,
            });
            lemming.interaction.object = object;
        } else if (name === LemmingState.CLIMBING_OVER) {
            if (![0, 1, 2, 3].some((drop) => this.terrain.has(lemming.x, lemming.y + drop)))
                return this.enter(lemming, LemmingState.FALLING);
        } else if (name === LemmingState.BUILDER_SHRUG && lemming.direction < 0) lemming.x++;
        else if (name === LemmingState.STUNNED) {
            lemming.recovery.loopsLeft = 1;
            this.audio.playEffect(14);
        } else if (name === LemmingState.EXITING) this.audio.playEffect(10);
        else if (name === LemmingState.SPLATTING) this.audio.playEffect(15);
        else if (name === LemmingState.BURNING) this.audio.playEffect(51);
        else if (name === LemmingState.DROWNING) {
            lemming.y &= ~7;
            this.audio.playEffect(17);
        } else if (name === LemmingState.EXPLODING && lemming.fall.distance !== 0) {
            lemming.animation.frame = 16;
            lemming.animation.hidden = true;
        }
        if (previous === LemmingState.BLOCKING) this.rebuildBlockerFields();
        if (previous === LemmingState.ATTRACTING || name === LemmingState.ATTRACTING)
            rebuildAttractors(this);
        return true;
    }

    jumpIsObstructed(lemming) {
        for (let height = 1; height <= 10; height++)
            if (this.terrain.has(lemming.x, lemming.y - height)) return true;
        return false;
    }

    setAnimation(lemming, id) {
        const data = this.tables.stateVisuals[id];
        if (!data) throw new RangeError(`Unknown Tribes visual ${id}`);
        Object.assign(lemming.animation, {
            sprite: data.sprite,
            frame: data.frame,
            directionFrames: data.directionFrames,
            offsetX: lemming.direction > 0 ? data.right : data.left,
            offsetY: data.y,
            width: 16,
            height: data.height,
            hidden: false,
        });
    }

    animationLength(lemming) {
        const animation = this.world.common.lemmings.get(lemming.animation.sprite);
        if (!animation) throw new UnportedTribesBehavior(`animation ${lemming.animation.sprite}`);
        return animation.length;
    }

    assignSkill(lemming, slot) {
        if (!lemming?.active || !Number.isInteger(slot) || slot < 0 || slot >= 8) return false;
        const skill = this.world.level.skills[slot];
        if (!this.world.skillCounts[slot] || !stateAllowsSkill(this.tables, lemming.stateId, skill))
            return false;
        const name = SKILLS.get(skill);
        if (!name) throw new UnportedTribesBehavior(`skill ${this.tables.skillNames[skill]}`);
        if (skill === 2) {
            if (lemming.abilities.runner) return false;
            lemming.abilities.runner = true;
            if (lemming.state === LemmingState.WALKING) this.enter(lemming, LemmingState.RUNNING);
        } else if ([10, 12, 18, 22, 40, 41, 42].includes(skill)) {
            const ability = {
                10: "skater",
                12: "swimmer",
                18: "climber",
                22: "floater",
                40: "parachuter",
                41: "slider",
                42: "rockClimber",
            }[skill];
            if (lemming.abilities[ability]) return false;
            lemming.abilities[ability] = true;
        } else if (skill === 24) {
            if (!this.armBomb(lemming)) return false;
        } else if (skill === 51) {
            if (!this.placeBlockerField(lemming)) return false;
            this.enter(lemming, name);
        } else if (!this.enter(lemming, name, { assigning: true })) return false;
        this.world.skillCounts[slot]--;
        if (skill !== 1 || lemming.state !== LemmingState.JUMPING) this.audio.playEffect(13);
        return true;
    }

    launch(lemming, vx, vy) {
        // A launcher supplies a new impulse, overriding any retained action values.
        this.enter(lemming, LemmingState.LAUNCHED);
        launchLemming(lemming, vx, vy, this.tables.gravityDelays);
    }

    lemmingsAt(x, y) {
        return collectLemmingsUnderPointer(this.lemmings, this.tables, x, y);
    }

    /** PROCESS:b9f2 tries populated priority buckets until one assignment succeeds. */
    assignSkillAt(x, y, slot) {
        for (const lemming of this.lemmingsAt(x, y))
            if (this.assignSkill(lemming, slot)) return lemming;
        return null;
    }

    armBomb(lemming) {
        if (lemming.bomb.ticksLeft !== null) return false;
        lemming.bomb.ticksLeft = 75;
        return true;
    }

    nuke() {
        this.nuking = true;
    }

    advanceBombTimers(steps) {
        for (const lemming of this.lemmings) {
            if (!lemming.active || lemming.bomb.ticksLeft === null) continue;
            lemming.bomb.ticksLeft = Math.max(0, lemming.bomb.ticksLeft - steps);
            if (lemming.bomb.ticksLeft !== 0) continue;
            if (this.classic) {
                this.enter(lemming, LemmingState.EXPLODING);
                lemming.bomb.ticksLeft = null;
                this.audio.playEffect(33);
            } else {
                blastLemmings(this, lemming.x, lemming.y);
                this.remove(lemming);
            }
        }
    }

    remove(lemming) {
        const wasBlocker = lemming.state === LemmingState.BLOCKING;
        lemming.active = false;
        if (lemming.state === LemmingState.SUPER_LEMMING)
            lemming.superLemming.controller.phase = "inactive";
        if (this.laserOwner === lemming) this.laserOwner = null;
        if (wasBlocker) this.rebuildBlockerFields();
        if (lemming.state === LemmingState.ATTRACTING) rebuildAttractors(this);
    }

    checkCollisions(lemming) {
        if (!lemming.active) return;
        const { x, y } = lemming;
        const bounds = this.limits;
        if (x <= bounds.left || x >= bounds.right || y <= bounds.top || y > bounds.bottom) {
            this.audio.playEffect(11);
            return this.remove(lemming);
        }
        if (lemming.state !== LemmingState.STUNNED && lemming.state !== LemmingState.SPLATTING) {
            const cell = this.terrain.cellAt(x, y);
            // PROCESS:04a5 precedes both point matching and the Classic blocker grid.
            if (
                cell &&
                cell.flags & CellFlags.ATTRACTOR &&
                lemming.state === LemmingState.WALKING &&
                (this.random.next() & 12) === 0
            ) {
                this.enter(lemming, this.classic ? LemmingState.STUNNED : LemmingState.DANCING);
                return;
            }
            if (cell && matchesCollisionPoint(cell, x, y)) {
                const kind = cell.attributes & CellAttributes.COLLISION_KIND_MASK;
                const id =
                    (cell.flags & CellFlags.COLLISION_INDEX_MASK) >>
                    CellFlags.COLLISION_INDEX_SHIFT;
                if (kind === CollisionKind.ENVIRONMENT) {
                    if (id === 0 && lemming.state !== LemmingState.EXITING)
                        this.enter(lemming, LemmingState.EXITING);
                    else if (id === 1 && lemming.state !== LemmingState.DROWNING) {
                        if (
                            ![
                                LemmingState.SWIMMING,
                                LemmingState.KAYAKING,
                                LemmingState.SURFING,
                            ].includes(lemming.state)
                        )
                            this.enter(
                                lemming,
                                lemming.abilities.swimmer
                                    ? LemmingState.SWIMMING
                                    : LemmingState.DROWNING,
                            );
                    } else if (id === 2) this.collideWithIce(lemming);
                } else if (kind === CollisionKind.OBJECT) this.collideWithObject(lemming, id);
            }
        }
        if (this.classic && lemming.active) {
            const direction = this.blockerGrid[(lemming.y >> 2) * 328 + (lemming.x >> 2)];
            if (direction === 1) lemming.direction = -1;
            else if (direction === 2) lemming.direction = 1;
        }
    }

    pureCollision(x, y) {
        const cell = this.terrain.cellAt(x, y);
        if (
            !cell ||
            (cell.attributes & CellAttributes.COLLISION_KIND_MASK) !== CollisionKind.ENVIRONMENT
        )
            return "other";
        return (
            ["exit", "water", "ice"][
                (cell.flags & CellFlags.COLLISION_INDEX_MASK) >> CellFlags.COLLISION_INDEX_SHIFT
            ] ?? "other"
        );
    }

    /** PROCESS:b433/b462. Six reusable splashes advance once per presentation, including fast mode. */
    splash(x, y) {
        const splash = this.splashes.find((entry) => !entry.active);
        if (splash) Object.assign(splash, { active: true, frame: 0, x: x - 7, y: (y & ~7) - 20 });
    }

    /** PROCESS:b69a. The strict balloon rectangle is checked after all projectile movement. */
    popBalloonsWithProjectiles() {
        for (const lemming of this.lemmings) {
            if (!lemming.active || lemming.state !== LemmingState.BALLOONING) continue;
            for (const projectile of this.projectiles.slots) {
                if (projectile.phase === "inactive" || projectile.kind === "throw") continue;
                const tip = projectile.tip;
                if (
                    !tip ||
                    tip.x <= lemming.x - 7 ||
                    tip.x >= lemming.x + 7 ||
                    tip.y <= lemming.y - 30 ||
                    tip.y >= lemming.y - 10
                )
                    continue;
                lemming.animation.frame = 18;
                lemming.attachment = {
                    bank: "internal",
                    sprite: 1,
                    frame: 0,
                    x: lemming.x - 32,
                    y: lemming.y - 64,
                };
            }
        }
    }

    collideWithIce(lemming) {
        if (this.skipIceCollision) {
            this.skipIceCollision = false;
            return;
        }
        // PROCESS:07bc advances by one byte while comparing words; preserve that exclusion set.
        if (this.tables.iceExcludedStates.includes(lemming.stateId)) return;
        if (lemming.abilities.skater) {
            if (lemming.state !== LemmingState.SKATING) this.enter(lemming, LemmingState.SKATING);
        } else if (lemming.state !== LemmingState.SLIDING_ON_ICE)
            this.enter(lemming, LemmingState.SLIDING_ON_ICE);
    }

    collideWithObject(lemming, id) {
        const collision = this.world.collisionObjects[id];
        if (!collision) throw new RangeError(`Missing collision object ${id}`);
        const { object, action } = collision;
        // PROCESS:0482 points these four collision entries to the shared return path.
        if ([0, 1, 3, 4].includes(action)) return;
        if (action === 2 || action === 5)
            return catchTransport(this, lemming, object, action === 5);
        if (action === 9) return collideWithLauncher(this, lemming, object);
        if (action === 11) return collideWithTrampoline(this, lemming, object);
        if (action === 7) return collideWithSpring(this, lemming, object);
        if (action === 10) return pressValveButton(this, lemming, object);
        if (action === 12) return enterTeleporter(this, lemming, object);
        if (action === 6) {
            if (object.triggered) return;
            object.triggered = true;
            this.enter(lemming, LemmingState.TRAP_CAUGHT);
            this.animateObject(object);
        } else if (action === 8) {
            const [minimum, maximum, death] = object.parameters;
            const frame = object.parts[0].frame;
            if (lemming.stateId === death || frame < minimum || frame > maximum) return;
            const name =
                death === 95 ? LemmingState.BURNING : death === 94 ? LemmingState.SPLATTING : null;
            if (!name) throw new UnportedTribesBehavior(`object death ${death}`);
            this.enter(lemming, name);
        } else throw new UnportedTribesBehavior(`object collision ${action}`);
    }

    updateCollisionObjects() {
        for (const { object, action } of this.world.collisionObjects) {
            if (object.parts[0].frame === object.parameters[6] && object.parameters[7] !== 0)
                this.audio.playEffect(object.parameters[7]);
            if (action === 6 && object.triggered && this.animateObject(object))
                object.triggered = false;
            else if (action === 9 && object.triggered && this.animateObject(object)) {
                if (object.parameters[3] & 2) object.triggered = false;
            } else if (action === 11 && object.triggered && this.animateObject(object))
                object.triggered = false;
            else if (action === 12 && object.triggered && this.animateObject(object))
                object.triggered = false;
            else if (action === 7) updateSpring(this, object);
            else if (action === 13) updateFillOutlet(this, object);
            else if (action === 0 || action === 3) updateTransport(this, object, action === 3);
            // L2:3e89 has no update handler for these entries; their collisions may still act.
            else if (![1, 2, 4, 5, 6, 8, 9, 10, 11, 12, 14].includes(action))
                throw new UnportedTribesBehavior(`object update ${action}`);
        }
    }

    animateObject(object, direction = 1) {
        if (this.paused) return false;
        let complete = true;
        for (const part of object.parts) {
            if (part.graphic === METADATA_ONLY_GRAPHIC) continue;
            const count = this.partAnimationLength(part);
            if (direction > 0 && count === 1 && !(part.graphic & ObjectGraphicFlags.SPRITE))
                continue;
            part.frame += direction;
            if (!(part.graphic & ObjectGraphicFlags.SPRITE)) part.dirty = true;
            object.lastAnimationValue = part.frame;
            if (direction > 0 ? part.frame >= count : part.frame <= 0)
                part.frame = direction > 0 ? 0 : count - 1;
            else complete = false;
        }
        return complete;
    }

    partAnimationLength(part) {
        if (!(part.graphic & ObjectGraphicFlags.SPRITE))
            return this.world.style.animations[
                part.graphic & ObjectGraphicFlags.ANIMATION_INDEX_MASK
            ].frames.length;
        const bank =
            part.graphic & ObjectGraphicFlags.BUILTIN_BANK
                ? part.graphic & ObjectGraphicFlags.INTERNAL_BANK
                    ? this.world.common.internal
                    : this.world.common.masks
                : this.world.style.sprites;
        return bank.animations[part.graphic & ObjectGraphicFlags.ANIMATION_INDEX_MASK].length;
    }

    advanceAutomaticObjects(steps) {
        for (const object of this.world.objects)
            for (const part of object.parts) {
                if (part.graphic & ObjectGraphicFlags.SPRITE) {
                    part.displayFrame = part.frame;
                    if (steps && part.graphic & ObjectGraphicFlags.AUTO_ANIMATE) {
                        if (++part.frame === this.partAnimationLength(part)) {
                            part.frame = 0;
                            if (part.graphic & ObjectGraphicFlags.PLAY_ONCE)
                                part.graphic &= ~(
                                    ObjectGraphicFlags.PLAY_ONCE | ObjectGraphicFlags.AUTO_ANIMATE
                                );
                        }
                    }
                    continue;
                }
                if (part.graphic === METADATA_ONLY_GRAPHIC) continue;
                if (part.graphic & ObjectGraphicFlags.AUTO_ANIMATE) {
                    part.frame = (part.frame + steps) % this.partAnimationLength(part);
                    part.dirty = true;
                }
                if (part.dirty || part.graphic & ObjectGraphicFlags.REDRAW) {
                    this.world.paintObjectBlocks(part);
                    part.dirty = false;
                    part.graphic &= ~(
                        ObjectGraphicFlags.PRESERVE_BLOCK_INDEX |
                        ObjectGraphicFlags.UPDATE_BACKGROUND |
                        ObjectGraphicFlags.REDRAW
                    );
                }
            }
    }

    blockerOrigin(lemming) {
        return { x: (lemming.x - 4) >> 2, y: (lemming.y - 6) >> 2 };
    }

    placeBlockerField(lemming) {
        const { x, y } = this.blockerOrigin(lemming);
        for (let row = 0; row < 3; row++)
            for (let column = 0; column < 3; column++)
                if (this.blockerGrid[(y + row) * 328 + x + column]) return false;
        for (let row = 0; row < 3; row++) this.blockerGrid.set([1, 3, 2], (y + row) * 328 + x);
        return true;
    }

    rebuildBlockerFields() {
        this.blockerGrid.fill(0);
        for (const lemming of this.lemmings)
            if (lemming.active && lemming.state === LemmingState.BLOCKING)
                this.placeBlockerField(lemming);
    }

    catchNearbyChain(lemming) {
        return this.chains.catch(lemming);
    }

    addInternalTerrain(...args) {
        this.world.addInternalTerrain(...args);
    }
    removeMaskedTerrain(...args) {
        this.world.removeMaskedTerrain(...args);
    }
}

function danceAtAttractor(simulation, lemming) {
    const cell = simulation.terrain.cellAt(lemming.x, lemming.y);
    if (!cell || !(cell.flags & CellFlags.ATTRACTOR))
        return simulation.enter(lemming, LemmingState.WALKING);
    if (!simulation.terrain.has(lemming.x, lemming.y))
        return simulation.enter(lemming, LemmingState.FALLING);
    lemming.animation.frame = (lemming.animation.frame + 1) % simulation.animationLength(lemming);
}
