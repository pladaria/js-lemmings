import { LemmingState } from "../lemming-states.mjs";
const NEIGHBORS = [
    [1, 0, 1],
    [1, 1, 2],
    [0, 1, 4],
    [-1, 1, 8],
    [-1, 0, 16],
];

/** L2:33a9/PROCESS:7f4c. Four shared emitters, each retaining eighty individual grains. */
export class TribesFill {
    constructor(simulation) {
        this.simulation = simulation;
        this.systems = Array.from({ length: 4 }, () => ({
            phase: "inactive",
            count: 0,
            kind: 0,
            direction: 1,
            particles: Array.from({ length: 80 }, () => ({ x: 0, y: 0, direction: 0 })),
        }));
    }

    reserve(kind, direction) {
        const system = this.systems.find((entry) => entry.phase === "inactive");
        if (!system) return null;
        Object.assign(system, { phase: "active", count: 0, kind, direction });
        return system;
    }

    /** The count advances only after both grains have an empty source pixel. */
    emitPair(system, x, y, direction) {
        const terrain = this.simulation.terrain;
        if (system.count === 78 || terrain.has(x, y)) return false;
        Object.assign(system.particles[system.count], { x, y, direction });
        if (terrain.has(x, y - 1)) return false;
        Object.assign(system.particles[system.count + 1], { x, y: y - 1, direction });
        system.count += 2;
        return true;
    }

    update() {
        for (const system of this.systems) {
            if (system.phase === "inactive" || system.count === 0) continue;
            let moving = false;
            for (const particle of system.particles) {
                if (!this.updateGrain(system, particle)) continue;
                moving = true;
                if (this.updateGrain(system, particle)) moving = true;
            }
            if (!moving) system.phase = "finishing";
        }
    }

    updateGrain(system, particle) {
        const { bounds } = this.simulation.world.level;
        const { x, y, direction } = particle;
        if (
            x < bounds.left + 16 ||
            x > bounds.right + 336 ||
            y < bounds.top + 16 ||
            y > bounds.bottom + 176
        ) {
            particle.x = particle.y = 0;
            return false;
        }
        if ((x === 0 && y === 0) || direction === 0) return false;
        const terrain = this.simulation.terrain;
        let neighbors = 0;
        for (const [dx, dy, bit] of NEIGHBORS) if (terrain.has(x + dx, y + dy)) neighbors |= bit;
        const action =
            this.simulation.tables.fillRules[system.kind][neighbors + (direction === -1 ? 0 : 32)];
        if (action === "settle") {
            terrain.depositPixel(x, y, 3);
            particle.direction = 0;
            return false;
        }
        if (action === "fall") particle.y++;
        else if (action === "left" || action === "turnLeft") particle.x--;
        else particle.x++;
        if (action === "turnLeft" || action === "turnRight") particle.direction = -direction;
        return true;
    }

    /** VGA:3791 retires settled grains and makes a finished emitter reusable after presentation. */
    finishPresentation() {
        for (const system of this.systems) {
            if (system.phase === "inactive") continue;
            for (const particle of system.particles)
                if (particle.direction === 0) particle.x = particle.y = 0;
            if (system.phase === "finishing") system.phase = "inactive";
        }
    }

    draw(surface, originX = 0, originY = 0) {
        for (const system of this.systems) {
            if (system.phase === "inactive") continue;
            for (const particle of system.particles) {
                if (particle.x === 0 && particle.y === 0) continue;
                const x = particle.x - originX;
                const y = particle.y - originY;
                if (x >= 0 && x < surface.width && y >= 0 && y < surface.height)
                    surface.pixels[y * surface.width + x] = 3;
            }
        }
    }
}

/** PROCESS:50f9. Hold the pouring pose until the emitter is full or its spout is blocked. */
export function pourFiller(simulation, lemming) {
    let frame = lemming.animation.frame;
    if (frame === 4) {
        const system = lemming.filling.system;
        if (
            system.count !== 78 &&
            simulation.fill.emitPair(
                system,
                lemming.x + 4 * lemming.direction,
                lemming.y - 8,
                system.direction,
            )
        )
            return;
        if (system.count === 0) system.phase = "inactive";
    }
    if (++frame >= 11) return simulation.enter(lemming, LemmingState.WALKING);
    lemming.animation.frame = frame;
}
