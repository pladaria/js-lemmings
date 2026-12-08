import { advanceRasterPath } from "./projectile-motion.mjs";

/** PROCESS:a612/b49d. Two independently reserved trails with a strict pixel-count limit. */
export class TribesRopes {
    constructor(simulation) {
        this.simulation = simulation;
        this.trails = Array.from({ length: 2 }, () => ({ active: false, pixels: [] }));
    }

    reserve(projectile, capacity) {
        const trail = this.trails.find((entry) => !entry.active);
        if (!trail) return null;
        Object.assign(trail, {
            active: true,
            projectile,
            capacity,
            pixels: [],
            previous: { x: projectile.x, y: projectile.y },
        });
        return trail;
    }

    update() {
        for (const trail of this.trails) {
            if (!trail.active) continue;
            const projectile = trail.projectile;
            if (!projectile.wasVisible || projectile.hidden) {
                trail.active = false;
                continue;
            }
            const start = trail.previous;
            const width = Math.abs(projectile.x - start.x);
            const height = Math.abs(projectile.y - start.y);
            const count = Math.max(width, height);
            const point = { ...start };
            const path = {
                width,
                height,
                horizontal: width >= height,
                stepX: projectile.x < start.x ? -1 : 1,
                stepY: projectile.y < start.y ? -1 : 1,
                error: count >> 1,
            };
            trail.previous = { x: projectile.x, y: projectile.y };
            for (let step = 0; step < count; step++) {
                advanceRasterPath(point, path, 1);
                trail.pixels.push({ ...point });
                if (trail.pixels.length >= trail.capacity) {
                    trail.active = false;
                    projectile.wasVisible = false;
                    break;
                }
            }
            if (trail.active && projectile.phase === "inactive") {
                for (const { x, y } of trail.pixels) this.simulation.terrain.depositPixel(x, y, 4);
                trail.active = false;
                projectile.wasVisible = false;
            }
        }
    }

    draw(surface, originX = 0, originY = 0) {
        for (const trail of this.trails)
            if (trail.active)
                for (const { x, y } of trail.pixels) {
                    const px = x - originX;
                    const py = y - originY;
                    if (px >= 0 && px < surface.width && py >= 0 && py < surface.height)
                        surface.pixels[py * surface.width + px] = 4;
                }
    }
}
