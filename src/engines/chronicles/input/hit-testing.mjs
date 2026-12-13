/** Resident 2155 uses strict sixteen-pixel bounds and the actor's current sprite position. */
export function pointerHitsActor(actor, point) {
    return (
        actor.motion.x > point.x - 16 &&
        actor.motion.x < point.x &&
        actor.motion.y > point.y - 16 &&
        actor.motion.y < point.y
    );
}

export function actorAtPointer(actors, point, current = null, { cycle = false } = {}) {
    // Actors are inserted oldest first; the original hover list follows them newest first.
    const ordered = actors.filter((actor) => !actor.removed).reverse();
    const index = ordered.indexOf(current);
    const start = index < 0 ? 0 : (index + Number(cycle)) % ordered.length;
    const scan = [...ordered.slice(start), ...ordered.slice(0, start)];
    const hit = (actor) => pointerHitsActor(actor, point);
    const candidate = scan.find(hit) ?? null;
    if (cycle && !candidate)
        return scan.find((actor) => actor.carriedTool) ?? (index < 0 ? null : current);
    if (!cycle || !candidate?.carriedTool) return candidate;
    // 2282 prefers empty hands when cycling overlapping actors. Hover itself keeps its owner.
    const candidateIndex = ordered.indexOf(candidate);
    const after = [...ordered.slice(candidateIndex + 1), ...ordered.slice(0, candidateIndex)];
    return after.find((actor) => hit(actor) && !actor.carriedTool) ?? candidate;
}

/** Overlay 2:16a3 excludes the panel's borders, gaps, clock and bottom row. */
export function toolbarAtPointer({ x, y }) {
    if (y <= 160 || y >= 199) return null;
    const action = [1, 36, 71, 106, 141].findIndex((left) => x >= left && x <= left + 33);
    if (action >= 0) return { type: "action", action: action + 1 };
    if (x >= 215 && x <= 248) return { type: "fast-forward" };
    if (x >= 250 && x <= 283) return { type: "pause" };
    if (x >= 285 && x <= 318) return { type: "nuke" };
    return null;
}
