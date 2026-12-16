import { createSchool, advanceSchool } from "./fish.mjs";
import { COLUMNS, ROWS } from "./resources/level.mjs";
import {
    Action,
    WEASEL,
    HAZARD,
    PUNCHES,
    change,
    wrap,
    footX,
    SOLID,
    STEEL,
    ACID,
    WATER,
    LAVA,
    canStandOnFluid,
    bodyRow,
    FLUID,
    CRUMBLING,
    PASS_THROUGH,
    BLOCKED,
    TRAMPOLINE,
    BODY_HEIGHT,
} from "./actions.mjs";
import { finishMiningStroke, startWork, workEventTime, workEvent } from "./terrain-actions.mjs";
import {
    GATE_SPEED,
    advanceGates,
    countCrossings,
    checkSwitches,
    checkTraps,
    checkWeasels,
    checkSensors,
} from "./triggers.mjs";
import {
    advanceBalloons,
    createBalloons,
    boardBalloon,
    advanceBoarding,
    impact,
    blastHeight,
    enterPool,
    emitWhileSinking,
    breakTerrain,
} from "./events.mjs";
import { advanceRoller } from "./rollers.mjs";
import { advanceWater, createWater, waterAt } from "./water.mjs";

import { checkGravitySounds, checkGravity, checkDevices, advanceTransfer } from "./devices.mjs";
export { Action };

export const SKILLS = ["Climb", "Float", "Bomb", "Block", "Build", "Bash", "Mine", "Dig"];
const BOMB_DELAY = 5;
const HAZARD_DURATION = 2; // 00408766, unlike drowning in a liquid, holds the actor in place.

function spawn({ x, y, direction, species, gravity = 1, climber = false, floater = false }) {
    const actor = {
        x,
        y: y + (gravity < 0 ? BODY_HEIGHT : 0),
        gravity,
        boost: 0,
        depth: 0.5,
        boarding: null,
        direction,
        species,
        climber,
        floater,
        removed: false,
        countdown: 0,
    };
    change(actor, Action.FALL);
    return actor;
}

// Row half-widths of the normal explosion mask at 004b1528, bottom first.
const BLAST = [1, 2, 3, 3, 3, 2, 1];
const EPSILON = 1e-9;

const STEP_SPEED = 5;
const FALL_SPEED = 20;
const LETHAL_DROP = 30;
const OPEN_AFTER = 10;
// 00445478 changes screen once the seven-second timer drops below one.
const RESULTS_DELAY = 6;
// 00425a75 starts the countdown with the unused time from the opening clip.
const RELEASE_DELAY = 1.3;
function motionSpeed(action) {
    if (action === Action.WALK || action === Action.CLIMB) return STEP_SPEED;
    return action === Action.FLOAT ? FALL_SPEED / 2 : FALL_SPEED;
}

export class Simulation {
    constructor(level, world, actors) {
        this.level = level;
        this.cells = world.cells.slice();
        this.terrainRevision = 0;
        this.actors = actors;
        const {
            hatches,
            enemies = [],
            lights = [],
            exits,
            inventory,
            levers = [],
            pads = [],
            traps = [],
            gates = [],
            portals = [],
            gravityPads = [],
            speedGates = [],
            water = [],
        } = world.gameplay;
        this.hatches = hatches.map((hatch) => ({
            ...hatch,
            released: 0,
            firstRelease: (hatch.openingDuration ?? 0) + RELEASE_DELAY,
            nextRelease: (hatch.openingDuration ?? 0) + RELEASE_DELAY,
            interval: actors.get(hatch.species).intervals.getFloat64((hatch.rate - 1) * 8, true),
        }));
        this.total = this.hatches.reduce((sum, hatch) => sum + hatch.count, 0);
        this.exits = createBalloons(exits);
        this.schools = (world.gameplay.schools ?? []).map(createSchool);
        this.swimTime = 0;
        this.particles = [];
        this.airborne = [];
        this.spray = [];
        this.debris = [];
        this.gates = gates.map((gate) => ({
            ...gate,
            passed: 0,
            closeAt: Infinity,
            position: Number(!gate.open),
            target: Number(!gate.open),
        }));
        this.pads = pads.map((pad) => ({ ...pad, pressedAt: null }));
        this.lights = lights.map((light) => ({ ...light }));
        this.traps = traps.map((trap) => ({
            ...trap,
            readyAt: 0,
            motion: trap.motion && {
                ...trap.motion,
                depth: trap.position?.depth ?? 0.5,
                elapsed: 0,
                untilScan: 0,
            },
            origin: { ...trap.origin },
            boxes: trap.boxes.map((box) => ({ ...box })),
        }));
        this.portals = new Map(portals.map((portal) => [portal.id, portal]));
        this.gravityPads = gravityPads.map((pad) => ({ ...pad, startedAt: null }));
        this.speedGates = speedGates.map((gate) => ({ ...gate }));
        this.levers = levers.map((lever) => ({ ...lever, readyAt: 0 }));
        this.devices = new Map(
            [
                ...this.speedGates,
                ...this.gravityPads,
                ...this.traps,
                ...this.lights,
                ...this.levers,
                ...this.pads,
            ].map((device) => [device.id, device]),
        );
        this.crumbling = new Map();
        this.water = createWater(this.cells, water);
        this.skills = new Map();
        inventory.forEach((count, index) => {
            if (count > 0) this.skills.set(SKILLS[index], count);
        });
        this.skill = this.skills.keys().next().value;
        this.lemmings = enemies.map(spawn);
        this.hasEnemies = Boolean(enemies.length);
        for (const actor of this.lemmings) if (this.supported(actor)) change(actor, Action.WALK);
        this.released = 0;
        this.saved = 0;
        this.elapsed = 0;
        this.result = null;
    }
    get finished() {
        return this.result !== null;
    }
    get resultsReady() {
        return this.finished && this.elapsed + EPSILON >= this.result.showAt;
    }
    get animating() {
        return (
            this.debris.length > 0 ||
            this.particles.length > 0 ||
            this.spray.length > 0 ||
            this.airborne.length > 0 ||
            this.exits.some((exit) => exit.departing && !exit.gone)
        );
    }
    advanceEffects(dt) {
        advanceBalloons(this, dt);
        // Flocking forces in the original are per update, not per second.
        if (this.schools.length) {
            this.swimTime += dt;
            while (this.swimTime + EPSILON >= 1 / 60) {
                for (const school of this.schools) advanceSchool(school, 1 / 60);
                this.swimTime -= 1 / 60;
            }
        }
        for (const name of ["debris", "particles", "airborne", "spray"]) {
            const items = this[name];
            if (!items.length) continue;
            for (const item of items) item.age += dt;
            this[name] = items.filter((item) => item.age < item.duration);
        }
    }
    get stock() {
        return this.skills.get(this.skill) ?? 0;
    }
    // 00425dc3 updates the interval. The current countdown is independent
    // and only picks up the new interval on the next release (00425a75).
    changeRate(hatch, step) {
        hatch.rate = Math.max(hatch.minRate, Math.min(hatch.maxRate, hatch.rate + step));
        const { intervals } = this.actors.get(hatch.species);
        hatch.interval = intervals.getFloat64((hatch.rate - 1) * 8, true);
    }
    selectSkill(skill) {
        if (this.finished || !this.skills.has(skill)) return false;
        this.skill = skill;
        return true;
    }
    // 00442626 closes the entrances, then starts the five-second global
    // countdown. After that, flappers start 50 ms apart (004b15e8).
    nuke() {
        if (this.finished || this.nukeTime != null) return;
        this.nukeTime = this.elapsed + BOMB_DELAY;
        this.nextBlast = this.nukeTime;
        for (const hatch of this.hatches) hatch.count = hatch.released;
    }
    beginExplosion(actor) {
        actor.countdown = 0;
        if (actor.action === Action.BLOCK) this.markBlocker(actor, false);
        actor.transfer = null;
        finishMiningStroke(actor);
        actor.floatingBlast = actor.action === Action.FLOAT;
        change(actor, Action.EXPLODE);
        if (this.nukeTime == null) this.sound?.("ohno", actor);
    }
    get remaining() {
        return Math.max(0, Math.ceil(this.level.seconds - this.elapsed));
    }
    canAssign(actor) {
        if (
            !actor ||
            actor.boarding ||
            actor.species === WEASEL ||
            actor.removed ||
            actor.transfer ||
            !this.stock ||
            this.finished ||
            actor.action === Action.EXPLODE ||
            actor.action === Action.DROWN
        )
            return false;
        switch (this.skill) {
            case "Climb":
                return !actor.climber;
            case "Float":
                return !actor.floater;
            case "Bomb":
                return !actor.countdown;
            case "Dig":
                if (this.cell(footX(actor), bodyRow(actor, -1)) & (WATER | ACID)) return false;
                return this.canWork(actor);
            case "Mine":
            case "Bash":
            case "Build":
            case "Block":
                return this.canWork(actor);
            default:
                return false;
        }
    }
    canWork(actor) {
        // 00459f70 excludes the selected action itself. The other ground
        // skills may interrupt a stroke as long as the actor is supported.
        if (actor.action === this.skill.toLowerCase()) return false;
        return (
            (actor.action === Action.WALK || actor.action === Action.SHRUG || !!actor.work) &&
            this.supported(actor)
        );
    }
    assign(actor) {
        if (!this.canAssign(actor) || !this.lemmings.includes(actor)) return false;
        switch (this.skill) {
            case "Bomb":
                actor.countdown = BOMB_DELAY;
                break;
            case "Block":
                finishMiningStroke(actor);
                change(actor, Action.BLOCK);
                this.markBlocker(actor, true);
                break;
            case "Build":
            case "Mine":
            case "Dig":
            case "Bash":
                finishMiningStroke(actor);
                startWork(
                    actor,
                    this.skill.toLowerCase(),
                    this.actors.get(actor.species).animations,
                );
                break;
            case "Climb":
                actor.climber = true;
                break;
            case "Float":
                actor.floater = true;
                break;
        }
        this.sound?.("action");
        this.skills.set(this.skill, this.stock - 1);
        return true;
    }
    supported(actor) {
        // 0042e8f3 compensates for the left-facing foot except while
        // building or bashing. Movement still uses the leading foot.
        const leading = actor.action === Action.BUILD || actor.action === Action.BASH;
        const x = leading ? footX(actor) : Math.floor(actor.x);
        const flags = this.cell(x, bodyRow(actor, -1));
        if (!flags || flags & (PASS_THROUGH | TRAMPOLINE)) return false;
        // Only a pure fluid cell requires a matching species (0042e8a7).
        if (flags === WATER || flags === ACID || flags === LAVA)
            return canStandOnFluid(actor, flags);
        return true;
    }
    markBlocker(actor, active) {
        const x = Math.floor(actor.x);
        for (let offset = 0; offset <= BODY_HEIGHT; offset++) {
            const y = bodyRow(actor, offset);
            if (y < 0 || y >= ROWS) continue;
            const index = y * COLUMNS + x;
            if (active) this.cells[index] |= BLOCKED;
            else this.cells[index] &= ~BLOCKED;
        }
    }
    // A terrain event affects every walker, including those released during a long
    // frame. Stop the whole simulation at each event before spending the rest of dt.
    advance(seconds) {
        const end = this.elapsed + seconds;
        while (!this.resultsReady && end - this.elapsed > EPSILON) {
            const deadline = this.result?.showAt ?? this.level.seconds;
            let due = Math.min(this.nextBlast ?? Infinity, deadline);
            for (const hatch of this.hatches) {
                if (hatch.released < hatch.count) due = Math.min(due, hatch.nextRelease);
            }
            for (const deadline of this.crumbling.values()) due = Math.min(due, deadline);
            let dt = Math.min(end, due) - this.elapsed;
            for (const actor of this.lemmings) {
                if (actor.boarding) {
                    dt = Math.min(dt, 1 - actor.age);
                    continue;
                }
                const rate = actor.boost ? 2 : 1;
                if (actor.species === WEASEL && PUNCHES.includes(actor.action)) {
                    const clip = this.actors.get(WEASEL).animations[actor.action];
                    dt = Math.min(dt, (clip.duration - actor.age) / rate);
                }
                if (actor.boost) dt = Math.min(dt, actor.boost);
                if (actor.transfer) {
                    const { entryTime, source, exitTime } = actor.transfer;
                    dt = Math.min(dt, (entryTime + source.delay + exitTime - actor.age) / rate);
                }
                // A trigger can change the ground beneath another walker in the same frame.
                if (
                    [Action.WALK, Action.FALL, Action.OPEN, Action.FLOAT, Action.CLIMB].includes(
                        actor.action,
                    )
                ) {
                    dt = Math.min(dt, (1 - actor.travel) / rate / motionSpeed(actor.action));
                }
                if (actor.countdown) dt = Math.min(dt, actor.countdown);
                if (actor.action === Action.EXPLODE)
                    dt = Math.min(
                        dt,
                        (this.actors.get(actor.species).animations.explode.duration - actor.age) /
                            rate,
                    );
                if (actor.work) dt = Math.min(dt, (workEventTime(actor) - actor.age) / rate);
            }
            for (const trap of this.traps) {
                // Keep the fastest roller from skipping a column between collision tests.
                if (trap.motion && trap.enabled) dt = Math.min(dt, 0.5 / trap.motion.speed);
                if (trap.readyAt > this.elapsed + EPSILON)
                    dt = Math.min(dt, trap.readyAt - this.elapsed);
            }
            for (const gate of this.gates) {
                if (gate.closeAt > this.elapsed) dt = Math.min(dt, gate.closeAt - this.elapsed);
                if (gate.position !== gate.target)
                    dt = Math.min(dt, Math.abs(gate.target - gate.position) / GATE_SPEED);
            }
            dt = Math.max(0, dt);
            this.elapsed += dt;
            for (const [index, deadline] of this.crumbling) {
                if (this.elapsed + EPSILON < deadline) continue;
                this.cells[index] = 0;
                this.crumbling.delete(index);
                this.terrainRevision++;
            }
            advanceWater(this.cells, this.water, dt);
            this.advanceEffects(dt);
            advanceGates(this, dt);
            for (const trap of this.traps) {
                if (trap.motion && trap.enabled && dt > 0) advanceRoller(this, trap, dt);
            }
            for (const actor of this.lemmings) {
                const rate = actor.boost ? 2 : 1;
                actor.boost = actor.boost > dt + EPSILON ? actor.boost - dt : 0;
                this.advanceActor(actor, dt * rate);
            }
            checkSensors(this);
            checkGravitySounds(this);
            checkTraps(this);
            if (this.hasEnemies) checkWeasels(this);
            for (const actor of this.lemmings) {
                if (actor.removed) continue;
                if (actor.countdown) {
                    actor.countdown = Math.max(0, actor.countdown - dt);
                    if (actor.countdown < EPSILON) {
                        this.beginExplosion(actor);
                    }
                }
                if (
                    actor.action === Action.EXPLODE &&
                    actor.age + EPSILON >=
                        this.actors.get(actor.species).animations.explode.duration
                )
                    this.explode(actor);
                while (actor.work && actor.age + EPSILON >= workEventTime(actor))
                    workEvent(this, actor);
            }
            if (this.nextBlast <= this.elapsed + EPSILON) {
                const next = this.lemmings.find(
                    (actor) =>
                        !actor.removed &&
                        !actor.boarding &&
                        actor.species !== WEASEL &&
                        actor.action !== Action.EXPLODE,
                );
                if (next) this.beginExplosion(next);
                this.nextBlast = next ? this.nextBlast + 0.05 : Infinity;
            }
            for (const hatch of this.hatches) {
                if (hatch.released === hatch.count || hatch.nextRelease > this.elapsed + EPSILON)
                    continue;
                this.lemmings.push(spawn(hatch));
                this.released++;
                hatch.released++;
                hatch.nextRelease += hatch.interval;
                if (hatch.alternate) hatch.direction *= -1;
            }
            // 0040e003 checks support after terrain changes, including
            // crumbling floors, moving gates and other lemmings' strokes.
            for (const actor of this.lemmings) {
                if (!actor.removed && actor.action === Action.BLOCK && !this.supported(actor)) {
                    this.markBlocker(actor, false);
                    change(actor, Action.FALL);
                }
            }
            this.lemmings = this.lemmings.filter((actor) => !actor.removed);
            advanceBalloons(this, 0);
            // The result is fixed on timeout or when the last friendly actor leaves.
            // Objects, actors and the balloon continue moving until the movie starts.
            if (this.finished) continue;
            if (this.level.seconds - this.elapsed < EPSILON) this.elapsed = this.level.seconds;
            const empty =
                (this.nukeTime != null || this.released === this.total) &&
                this.lemmings.every((actor) => actor.species === WEASEL);
            if (!this.remaining || empty) {
                this.result = {
                    saved: this.saved,
                    success: this.saved >= this.level.required,
                    showAt: this.elapsed + RESULTS_DELAY,
                };
            }
        }
    }
    // 0041697e lowers the actor one more unit at the end of the animation.
    // 00408227 then centers the mask at (x, y + half the body height).
    explode(actor) {
        // Do not let accumulated fractional motion move a half-cell tie across the seam.
        const left = Math.floor(actor.x - BLAST.length / 2 + EPSILON);
        const bottom = Math.max(0, Math.floor(blastHeight(actor) - BLAST.length / 2 + EPSILON));
        for (const [row, radius] of BLAST.entries()) {
            const y = bottom + row;
            if (y >= ROWS) break;
            for (let x = left + 3 - radius; x <= left + 3 + radius; x++) {
                const index = y * COLUMNS + wrap(x);
                if (this.cells[index] & (STEEL | WATER | BLOCKED)) continue;
                if (this.cells[index] & SOLID && x % 4 === 0 && y % 4 === 0)
                    breakTerrain(this, x, y, 0, 0.01);
                this.cells[index] = 0;
            }
        }
        this.terrainRevision++;
        impact(this, actor, "explosion");
    }
    cell(x, y) {
        return this.cells[Math.min(ROWS - 1, Math.max(0, y)) * COLUMNS + (x & 255)];
    }
    // Consume the same time budget across cell boundaries and animation transitions.
    advanceActor(actor, seconds) {
        while (seconds > 1e-10 && !actor.removed) {
            const { action, direction, gravity } = actor;
            if (actor.boarding) {
                advanceBoarding(this, actor, seconds);
                return;
            }
            if (actor.transfer) {
                seconds = advanceTransfer(this, actor, seconds);
                continue;
            }
            // A fall can begin directly above a solid cell (a hatch or a
            // newly built step). Test the starting boundary before descending.
            if (action === Action.FALL && actor.age === 0 && Number.isInteger(actor.y)) {
                const below = this.cell(footX(actor), bodyRow(actor, -1));
                if (below && !(below & PASS_THROUGH)) {
                    this.onBoundary(actor);
                    continue;
                }
            }
            if (action === Action.DROWN) {
                if (actor.pool) emitWhileSinking(this, actor, seconds, FALL_SPEED / 2);
                actor.age += seconds;
                if (!actor.pool) {
                    actor.removed = actor.age > HAZARD_DURATION + EPSILON;
                    return;
                }
                // 00404372 sinks at half the falling speed, until the bottom is reached.
                actor.y -= (gravity * (seconds * FALL_SPEED)) / 2;
                if (
                    gravity > 0
                        ? actor.y < actor.pool.bottom + 1
                        : actor.y > actor.pool.bottom + actor.pool.depth - 1
                )
                    actor.removed = true;
                return;
            }
            if (action === Action.EXPLODE) {
                const foot = footX(actor);
                const height = gravity > 0 ? actor.y : ROWS - actor.y;
                const speed = actor.floatingBlast ? FALL_SPEED / 2 : FALL_SPEED;
                const end = Math.max(0, height - seconds * speed);
                // 0041697e tests the cell under the feet. Check each boundary crossed
                // during the crouch so a long frame cannot skip a thin platform.
                let floor = Math.floor(height);
                while (floor > end && !this.cell(foot, gravity > 0 ? floor - 1 : ROWS - floor))
                    floor--;
                actor.y -= gravity * (height - Math.max(end, floor));
                actor.age += seconds;
                return;
            }
            if (action === Action.BLOCK || actor.work) {
                if (action === Action.BLOCK) {
                    const offset = 0.5 - actor.depth;
                    actor.depth += Math.sign(offset) * Math.min(Math.abs(offset), 0.1 * seconds);
                }
                actor.age += seconds;
                return;
            }
            const flip = action === Action.FLIP;
            const punching = actor.species === WEASEL && PUNCHES.includes(action);
            const still = flip || action === Action.SHRUG || punching;
            const opening = action === Action.OPEN;
            const walking = action === Action.WALK;
            const climbing = action === Action.CLIMB;
            const speed = motionSpeed(action);
            const toBoundary = still ? Infinity : (1 - actor.travel) / speed;
            const toFrame =
                still || opening
                    ? this.actors.get(actor.species).animations[action].duration - actor.age
                    : Infinity;
            const next = Math.min(toBoundary, toFrame);
            const duration = seconds + EPSILON >= next ? next : seconds;
            actor.age += duration;
            seconds -= duration;
            if (!still) {
                actor.travel += duration * speed;
                if (walking) {
                    actor.x = wrap(actor.x + direction * duration * speed);
                    // 0042f957 separates walkers travelling in opposite directions.
                    const lane = 0.5 + direction * 0.25;
                    actor.depth +=
                        Math.sign(lane - actor.depth) *
                        Math.min(Math.abs(lane - actor.depth), duration * 1.2);
                } else actor.y += (climbing ? gravity : -gravity) * duration * speed;
            }
            if (duration === toFrame) {
                if (punching) {
                    actor.age = 0;
                    actor.action = Action.WALK;
                } else if (action === Action.SHRUG) change(actor, Action.WALK);
                else if (flip) {
                    // 00417cc6 finishes the flip. The old action's end hook backs up one cell.
                    actor.y += 2 * gravity;
                    change(actor, Action.WALK);
                } else {
                    actor.action = Action.FLOAT;
                    actor.age = 0;
                }
            }
            if (duration === toBoundary) {
                actor.x = wrap(Math.round(actor.x));
                actor.y = Math.round(actor.y);
                actor.travel = 0;
                this.onBoundary(actor);
            }
        }
    }
    enterWater(actor, foot) {
        const section = waterAt(this.water, wrap(foot), bodyRow(actor, -1));
        if (!section) return;
        if (canStandOnFluid(actor, section.acid ? ACID : section.lava ? LAVA : WATER)) {
            // Collision tests use whole rows. The renderer adds the fractional wave height.
            actor.y = Math.floor(section.bottom + section.depth + EPSILON);
        } else {
            actor.pool = section;
            enterPool(this, actor);
            actor.countdown = 0;
            change(actor, Action.DROWN);
        }
    }
    onBoundary(actor) {
        const { x, y, direction, action, gravity } = actor;
        const foot = footX(actor);
        if (boardBalloon(this, actor)) return;
        countCrossings(
            this,
            actor,
            STEP_SPEED,
            action === Action.FLOAT ? FALL_SPEED / 2 : FALL_SPEED,
        );
        if (checkDevices(this, actor)) return;
        checkSwitches(this, actor);
        const ahead = (offset) => this.cell(foot, bodyRow(actor, offset));
        if (y <= 0 || y >= ROWS) {
            if ([Action.FALL, Action.OPEN, Action.FLOAT].includes(action)) impact(this, actor);
            else actor.removed = true;
        } else if (action === Action.WALK) {
            if (checkGravity(this, actor)) return;
            // 0041bfdc checks blockers again at each candidate step height.
            let step = 0;
            while (
                step < BODY_HEIGHT &&
                ahead(step) & SOLID &&
                (actor.species === WEASEL || !(ahead(step) & BLOCKED))
            )
                step++;
            if (step < BODY_HEIGHT && actor.species !== WEASEL && ahead(step) & BLOCKED)
                actor.direction *= -1;
            else if (step === BODY_HEIGHT) {
                if (actor.climber) change(actor, Action.CLIMB);
                else actor.direction *= -1;
            } else if (step) actor.y += step * gravity;
            else if (!ahead(-1)) {
                if (ahead(-2)) actor.y -= gravity;
                else if (ahead(-3)) actor.y -= 2 * gravity;
                else change(actor, Action.FALL);
            }
            if (actor.action === Action.WALK && ahead(-1) & FLUID) this.enterWater(actor, foot);
        } else if (action === Action.CLIMB) {
            if (this.cell(foot - direction, bodyRow(actor, 3))) {
                actor.x = wrap(x - direction);
                actor.direction *= -1;
                change(actor, Action.FALL);
            } else if (!ahead(2)) change(actor, Action.FLIP);
        } else {
            if (actor.floater && action === Action.FALL && actor.fallen >= OPEN_AFTER) {
                actor.action = Action.OPEN;
                actor.age = 0;
            }
            actor.fallen++;
            const below = ahead(-1);
            if (!below || below & PASS_THROUGH) return;
            if (actor.fallen > LETHAL_DROP && !actor.floater && !canStandOnFluid(actor, below))
                impact(this, actor);
            else {
                change(actor, Action.WALK);
                if (below & FLUID) this.enterWater(actor, foot);
            }
        }
        if (actor.action === Action.WALK && ahead(-1) & HAZARD) {
            actor.countdown = 0;
            change(actor, Action.DROWN);
        }
        // 0041525b schedules a single-cell removal 400 ms after contact (0041563c).
        if (actor.action === Action.WALK && ahead(-1) & CRUMBLING) {
            const index = bodyRow(actor, -1) * COLUMNS + wrap(foot);
            if (!this.crumbling.has(index)) this.crumbling.set(index, this.elapsed + 0.4);
        }
    }
}
