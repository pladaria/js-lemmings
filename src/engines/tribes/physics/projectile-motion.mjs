const word = (value) => ((value + 32768) & 65535) - 32768;

/** PROCESS:accd. Projectile motion uses eighth-pixel positions, independently of actor motion. */
export function initializeProjectileMotion(projectile, x, y, vx, vy, gravityDelays, drag = 9) {
    Object.assign(projectile, {
        x,
        y,
        preciseX: word(x * 8),
        preciseY: word(y * 8),
        vx: word(vx * 8),
        vy: word(vy * 8),
        dragTicks: drag,
        gravityTicks: gravityDelays[Math.abs(vy)],
    });
}

/** PROCESS:ad0f. Horizontal speed also contributes to the projectile's next gravity delay. */
export function advanceProjectileMotion(projectile, gravityDelays, drag = 9) {
    const body = projectile;
    if (body.vx !== 0) {
        body.preciseX = word(body.preciseX + body.vx);
        if (Math.abs(body.vx) > 8 && --body.dragTicks < 0) {
            body.vx -= Math.sign(body.vx) * 8;
            body.dragTicks = drag;
        }
    }
    body.preciseY = word(body.preciseY + body.vy);
    if (--body.gravityTicks < 0) {
        body.vy = Math.min(64, body.vy + 8);
        body.gravityTicks = gravityDelays[Math.abs(body.vy) >> 3] + (Math.abs(body.vx) >> 4);
    }
    body.x = body.preciseX >> 3;
    body.y = body.preciseY >> 3;
    return { x: body.x, y: body.y };
}

/** PROCESS:ae2b. Quantization rounds positive nonzero speeds away from zero before table lookup. */
export function projectileHeading(vx, vy, grid) {
    const quantize = (value) =>
        value === 0 ? 0 : value < 0 ? Math.max(-8, value >> 3) : Math.min(8, (value >> 3) + 1);
    const x = quantize(vx);
    const y = quantize(vy);
    let heading;
    if (x < 0 && y >= 0) heading = 8 + grid[Math.abs(x) * 9 + y];
    else if (x >= 0 && y < 0) heading = 24 + grid[x * 9 + Math.abs(y)];
    else heading = (x < 0 ? 16 : 0) + grid[Math.abs(y) * 9 + Math.abs(x)];
    return heading < 32 ? heading : 0;
}

/** PROCESS:aeb6. The same eight offsets rotate through all four sprite quadrants. */
export function projectileTip(x, y, heading, offsets) {
    let [dx, dy] = offsets[heading & 7];
    if (heading >= 24) [dx, dy] = [dy, -dx];
    else if (heading >= 16) [dx, dy] = [-dx, -dy];
    else if (heading >= 8) [dx, dy] = [-dy, dx];
    return { x: x + dx, y: y + dy };
}

/** PROCESS:a7ae. Aimed shots start with a finite straight section before gravity takes over. */
export function initializeAimedProjectile(projectile, start, target, tables) {
    let dx = target.x - start.x;
    let dy = target.y - start.y;
    if (Math.abs(dx) < 16 && Math.abs(dy) < 16) return false;
    let distance = Math.floor(Math.sqrt(dx * dx + dy * dy));
    const angle = tables.arcsine[Math.floor((Math.abs(dy) * 256) / distance)];
    const gain = tables.projectileAimGain[angle >> 2];
    if (distance > 64) {
        dx = Math.trunc((dx * 64) / distance);
        dy = Math.trunc((dy * 64) / distance);
        distance = 64;
    }
    dx = word(dx * gain) >> 6;
    dy = word(dy * gain) >> 6;
    Object.assign(projectile, {
        x: start.x,
        y: start.y,
        vx: dx,
        vy: dy,
        phase: "aimed",
        spin: distance >> 3,
        path: {
            endX: start.x + dx,
            endY: start.y + dy,
            width: Math.abs(dx),
            height: Math.abs(dy),
            stepX: dx < 0 ? -1 : 1,
            stepY: dy < 0 ? -1 : 1,
            horizontal: Math.abs(dx) > Math.abs(dy),
            error: Math.max(Math.abs(dx), Math.abs(dy)) >> 1,
        },
    });
    return true;
}

/** PROCESS:ac2e/ab70. Preserve the integer raster's accumulated error across updates. */
export function advanceAimedProjectile(projectile, gravityDelays) {
    const path = projectile.path;
    advanceRasterPath(projectile, path, projectile.spin + 1);
    if (
        (projectile.x - path.endX) * path.stepX >= 0 &&
        (projectile.y - path.endY) * path.stepY >= 0
    ) {
        initializeProjectileMotion(
            projectile,
            projectile.x,
            projectile.y,
            projectile.vx >> 3,
            projectile.vy >> 3,
            gravityDelays,
            19,
        );
        projectile.phase = "ballistic";
    }
}

/** PROCESS:ac2e. Also used by the directly controlled Super Lemming flight. */
export function advanceRasterPath(point, path, steps) {
    for (let step = 0; step < steps; step++) {
        if (path.horizontal) {
            point.x += path.stepX;
            path.error -= path.height;
            if (path.error < 0) {
                point.y += path.stepY;
                path.error += path.width;
            }
        } else {
            point.y += path.stepY;
            path.error -= path.width;
            if (path.error < 0) {
                point.x += path.stepX;
                path.error += path.height;
            }
        }
    }
}

/** PROCESS:aeea/b08d. Projectile paths use a major-axis raster, unlike airborne actors. */
export function traceProjectile(terrain, start, target, radius = null) {
    const dx = Math.abs(target.x - start.x);
    const dy = Math.abs(target.y - start.y);
    const sx = target.x < start.x ? -1 : 1;
    const sy = target.y < start.y ? -1 : 1;
    const horizontal = dx > dy;
    const major = Math.max(dx, dy);
    // Both original rasterizers return X=0 when there are no steps, rather than the input X.
    if (major === 0)
        return {
            hit: false,
            position: { x: 0, y: start.y },
            impact: { x: 0, y: start.y },
        };
    const minor = Math.min(dx, dy);
    let error = major >> 1;
    let { x, y } = start;
    for (let step = 0; step < major; step++) {
        if (horizontal) x += sx;
        else y += sy;
        error -= minor;
        if (error < 0) {
            if (horizontal) y += sy;
            else x += sx;
            error += major;
        }
        if (radius !== null) {
            const corner = [
                [radius, 0],
                [radius * 2, radius],
                [radius, radius * 2],
                [0, radius],
            ].findIndex(([ox, oy]) => terrain.has(x + ox, y + oy));
            if (corner !== -1)
                return {
                    hit: true,
                    // b08d uses horizontal backtracking for the first three diamond probes.
                    position: backtrack(x, y, error, dx, dy, sx, sy, horizontal || corner < 3),
                    impact: { x, y },
                };
        } else {
            if (terrain.has(x, y))
                return {
                    hit: true,
                    position: backtrack(x, y, error, dx, dy, sx, sy, horizontal),
                    impact: { x, y },
                };
            if (terrain.has(x, y - 1))
                return {
                    hit: true,
                    position: backtrack(x, y - 1, error, dx, dy, sx, sy, horizontal),
                    impact: { x, y: y - 1 },
                };
        }
    }
    return { hit: false, position: { x, y: y + (radius ?? 0) }, impact: { x, y } };
}

function backtrack(x, y, error, dx, dy, sx, sy, horizontal) {
    if (horizontal) {
        x -= sx;
        if (error - dx + dy >= 0) y -= sy;
    } else {
        y -= sy;
        if (error - dy + dx >= 0) x -= sx;
    }
    return { x, y };
}
