import {
    initializeProjectileMotion,
    advanceProjectileMotion,
    projectileHeading,
    projectileTip,
    traceProjectile,
    initializeAimedProjectile,
    advanceAimedProjectile,
} from "./projectile-motion.mjs";
import { launchBlastWave } from "./blast.mjs";

/** PROCESS:a5f5. Ten reusable slots, shared by held equipment and airborne projectiles. */
export class TribesProjectiles {
    constructor(simulation) {
        this.simulation = simulation;
        this.slots = Array.from({ length: 10 }, () => ({
            phase: "inactive",
            x: 0,
            y: 0,
            vx: 0,
            vy: 0,
            heading: 0,
            spin: 0,
            hidden: false,
        }));
    }

    reserve(kind) {
        const projectile = this.slots.find((entry) => entry.phase === "inactive");
        if (!projectile) return null;
        projectile.phase = "held";
        projectile.kind = kind;
        return projectile;
    }

    release(projectile, x, y, vx, vy) {
        const { tables, terrain } = this.simulation;
        const start = { x: projectile.x, y: projectile.y };
        initializeProjectileMotion(projectile, x, y, vx, vy, tables.gravityDelays);
        projectile.phase = "ballistic";
        projectile.hidden = false;
        if (projectile.kind === "throw") {
            const collision = traceProjectile(terrain, start, { x, y }, 2);
            if (collision.hit) {
                projectile.phase = "inactive";
                return false;
            }
        } else {
            projectile.heading = projectileHeading(
                projectile.vx,
                projectile.vy,
                tables.projectileHeadingGrid,
            );
            projectile.tip = projectileTip(
                x,
                y,
                projectile.heading,
                tables.projectileTips[projectile.kind],
            );
            if (projectile.kind === "spear" && terrain.has(projectile.tip.x, projectile.tip.y)) {
                projectile.phase = "inactive";
                return false;
            }
        }
        return true;
    }

    aim(kind, start, target) {
        const projectile = this.reserve(kind);
        if (!projectile) return null;
        return this.aimReserved(projectile, start, target) ? projectile : null;
    }

    aimReserved(projectile, start, target) {
        const { tables, terrain } = this.simulation;
        if (!initializeAimedProjectile(projectile, start, target, tables)) {
            projectile.phase = "inactive";
            return null;
        }
        projectile.heading = projectileHeading(
            projectile.vx,
            projectile.vy,
            tables.projectileHeadingGrid,
        );
        projectile.tip = projectileTip(
            start.x,
            start.y,
            projectile.heading,
            tables.projectileTips.arrow,
        );
        if (terrain.has(projectile.tip.x, projectile.tip.y)) {
            projectile.phase = "inactive";
            return null;
        }
        return true;
    }

    update() {
        const simulation = this.simulation;
        const { tables, terrain } = simulation;
        for (const projectile of this.slots) {
            if (projectile.kind === "super") continue;
            if (projectile.phase === "inactive" || projectile.phase === "held") continue;
            const previous = { x: projectile.x, y: projectile.y };
            projectile.wasVisible = !projectile.hidden;
            if (projectile.kind === "throw")
                projectile.heading = (projectile.heading + projectile.spin) & 3;
            const aimed = projectile.phase === "aimed";
            if (aimed) advanceAimedProjectile(projectile, tables.gravityDelays);
            else
                advanceProjectileMotion(
                    projectile,
                    tables.gravityDelays,
                    projectile.kind === "arrow" || projectile.kind === "rope" ? 19 : 9,
                );
            if (projectile.kind !== "throw" && !aimed)
                projectile.heading = projectileHeading(
                    projectile.vx,
                    projectile.vy,
                    tables.projectileHeadingGrid,
                );
            const bounds = simulation.world.level.bounds;
            if (projectile.x <= bounds.left - 8 || projectile.x >= bounds.right + 344) {
                projectile.phase = "inactive";
                continue;
            }
            if (aimed && projectile.y >= bounds.bottom + 184) {
                projectile.phase = "inactive";
                continue;
            }
            if (projectile.y < bounds.bottom + 184)
                projectile.hidden = projectile.y <= bounds.top - 8;
            if (projectile.hidden) continue;
            if (simulation.pureCollision(projectile.x, projectile.y) === "water") {
                projectile.phase = "inactive";
                simulation.splash(projectile.x, projectile.y);
                continue;
            }
            if (projectile.kind === "throw") {
                const collision = traceProjectile(terrain, previous, projectile, 2);
                if (!collision.hit) continue;
                projectile.phase = "inactive";
                simulation.addInternalTerrain(
                    7,
                    projectile.heading,
                    collision.position.x,
                    collision.position.y,
                );
                simulation.effects.push({
                    bank: "internal",
                    sprite: 7,
                    frame: projectile.heading,
                    x: collision.position.x,
                    y: collision.position.y,
                    still: true,
                });
                continue;
            }
            const tip = projectileTip(
                projectile.x,
                projectile.y,
                projectile.heading,
                tables.projectileTips[projectile.kind === "rope" ? "arrow" : projectile.kind],
            );
            const collision = traceProjectile(terrain, projectile.tip, tip);
            if (!collision.hit) {
                projectile.tip = collision.position;
                continue;
            }
            projectile.phase = "inactive";
            if (projectile.kind === "explosive") {
                const { x, y } = collision.impact;
                simulation.removeMaskedTerrain(1, 0, x - 11, y - 13);
                simulation.effects.push({
                    bank: "internal",
                    sprite: 10,
                    frame: 0,
                    x: x - 15,
                    y: y - 17,
                });
                launchBlastWave(simulation, x, y);
            } else {
                const opposite = (projectile.heading + 16) & 31;
                const anchor = projectileTip(
                    collision.impact.x,
                    collision.impact.y,
                    opposite,
                    tables.projectileTips[projectile.kind === "rope" ? "arrow" : projectile.kind],
                );
                const sprite =
                    projectile.kind === "rope" ? 11 : projectile.kind === "arrow" ? 2 : 6;
                const frame =
                    projectile.kind === "spear" ? projectile.heading & 15 : projectile.heading;
                if (projectile.kind === "rope") Object.assign(projectile, anchor);
                simulation.addInternalTerrain(sprite, frame, anchor.x - 7, anchor.y - 7);
                simulation.effects.push({
                    bank: "internal",
                    sprite,
                    frame,
                    x: anchor.x - 7,
                    y: anchor.y - 7,
                    still: true,
                });
            }
        }
    }

    draw(surface, originX = 0, originY = 0) {
        const { internal } = this.simulation.world.common;
        for (const projectile of this.slots) {
            if (projectile.kind === "super") continue;
            if (projectile.phase === "inactive") continue;
            let sprite,
                frame,
                x = projectile.x,
                y = projectile.y;
            if (projectile.kind === "throw") {
                sprite = 7;
                frame = projectile.heading;
            } else if (projectile.kind === "spear") {
                sprite = 6;
                frame = projectile.heading & 15;
                x -= 7;
                y -= 7;
            } else if (projectile.kind === "arrow" || projectile.kind === "rope") {
                sprite = projectile.kind === "rope" ? 11 : 2;
                frame = projectile.heading;
                x -= 7;
                y -= 7;
            } else {
                sprite = 8;
                frame = this.simulation.tables.explosivePoses[projectile.heading];
                x--;
                y--;
            }
            surface.drawFrame(internal.animations[sprite][frame], x - originX, y - originY);
        }
    }
}
