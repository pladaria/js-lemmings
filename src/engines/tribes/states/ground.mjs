import { LemmingState } from "../lemming-states.mjs";
/** PROCESS:4e7f. Probe the next walking column, including the original five-pixel step limit. */
export function probeWalkingGround(terrain, x, y, direction) {
    x += direction;
    if (!terrain.has(x, y - 1)) {
        for (let drop = 0; drop <= 3; drop++)
            if (terrain.has(x, y + drop)) return { x, y: y + drop, kind: "ground" };
        return { x, y: y + 3, kind: "drop" };
    }
    for (let rise = 2; rise <= 5; rise++)
        if (!terrain.has(x, y - rise)) return { x, y: y - rise + 1, kind: "ground" };
    return { x, y, kind: "wall" };
}

/** PROCESS:4e0a. The walking pose follows position, including the turn displacement. */
export function walkLemming(world, lemming) {
    const ground = probeWalkingGround(world.terrain, lemming.x, lemming.y, lemming.direction);
    lemming.x = ground.x;
    lemming.y = ground.y;
    if (ground.kind === "wall") {
        if (lemming.abilities.rockClimber) return world.enter(lemming, LemmingState.ROCK_CLIMBING);
        if (lemming.abilities.climber) return world.enter(lemming, LemmingState.CLIMBING);
        if (lemming.walking.turnedLastTick) {
            lemming.x += lemming.direction;
            return world.enter(lemming, LemmingState.STUCK);
        }
        lemming.direction = -lemming.direction;
        lemming.walking.turnedLastTick = true;
        lemming.x += lemming.direction;
    } else if (ground.kind === "drop") {
        return world.enter(
            lemming,
            lemming.abilities.slider ? LemmingState.SLIDING : LemmingState.FALLING,
        );
    } else {
        lemming.walking.turnedLastTick = false;
    }
    lemming.animation.frame =
        ((lemming.x + lemming.animation.offsetX) & 7) | (lemming.direction < 0 ? 8 : 0);
}

/** PROCESS:7419 and 3754. Three downward probes; the contact pixel counts toward the fall. */
export function fallLemming(world, lemming) {
    lemming.animation.frame = (lemming.animation.frame + 1) & 3;
    let nextY = lemming.y;
    for (let step = 0; step < 3; step++) {
        nextY++;
        lemming.fall.distance++;
        if (world.terrain.has(lemming.x, nextY)) {
            lemming.y = nextY;
            if (lemming.fall.distance <= 64) return world.enter(lemming, LemmingState.WALKING);
            return world.enter(
                lemming,
                lemming.fall.distance <= 99 ? LemmingState.STUNNED : LemmingState.SPLATTING,
            );
        }
    }
    if (lemming.fall.distance >= 16) {
        // The slow-fall transition is initialized at the old Y before committing this tick's Y.
        if (lemming.abilities.parachuter) world.enter(lemming, LemmingState.PARACHUTING);
        else if (lemming.abilities.floater) world.enter(lemming, LemmingState.FLOATING);
    }
    lemming.y = nextY;
    world.catchNearbyChain(lemming);
}

/** PROCESS:5c15. Place on frame nine, warn on ten and advance two pixels on wrap. */
export function buildStairs(world, lemming) {
    const frame = (lemming.animation.frame = (lemming.animation.frame + 1) & 15);
    if (frame === 9) {
        const x = lemming.x + lemming.animation.offsetX - (lemming.direction < 0 ? 4 : 0);
        world.addInternalTerrain(13, 0, x, lemming.y - 1);
        return;
    }
    if (frame === 10 && lemming.building.bricksLeft <= 3) world.audio.playEffect(16);
    if (frame !== 0) return;

    const direction = lemming.direction;
    let x = lemming.x + direction;
    const y = lemming.y - 1;
    lemming.x = x;
    lemming.y = y;
    if (!world.terrain.has(x, y - 1)) {
        x += direction;
        if (!world.terrain.has(x, y - 1)) {
            lemming.building.bricksLeft--;
            lemming.x = x;
            if (lemming.building.bricksLeft === 0)
                return world.enter(lemming, LemmingState.BUILDER_SHRUG);
            if (!world.terrain.has(x + direction * 2, y - 9)) return;
        }
    }
    lemming.direction = -direction;
    lemming.x = x;
    world.enter(lemming, LemmingState.WALKING);
}

/** PROCESS:3c1f/3c05. Shrugs can lose their support before their animation finishes. */
export function shrugLemming(world, lemming) {
    if (!world.terrain.has(lemming.x, lemming.y)) return world.enter(lemming, LemmingState.FALLING);
    lemming.animation.frame++;
    const length = lemming.state === LemmingState.BUILDER_SHRUG ? 8 : 10;
    if (lemming.animation.frame >= length) world.enter(lemming, LemmingState.WALKING);
}

/** PROCESS:7584. The optional recovery loop runs from frame eight through frame 21. */
export function recoverFromFall(world, lemming) {
    if (!world.terrain.has(lemming.x, lemming.y)) return world.enter(lemming, LemmingState.FALLING);
    let frame = lemming.animation.frame + 1;
    if (frame === 22 && --lemming.recovery.loopsLeft !== 0) frame = 8;
    lemming.animation.frame = frame;
    if (frame === 35) world.enter(lemming, LemmingState.WALKING);
}
