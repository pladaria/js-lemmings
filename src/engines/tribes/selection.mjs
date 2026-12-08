import { hasPermanentSkill } from "./lemming.mjs";

/** PROCESS:baa9. Hit rectangles include their right and bottom endpoints. */
export function collectLemmingsUnderPointer(lemmings, tables, x, y) {
    const candidates = Array(5).fill(null);
    let probeY = y;
    for (const lemming of lemmings) {
        if (!lemming.active) continue;
        const { animation } = lemming;
        const left = lemming.x + animation.offsetX;
        const top = lemming.y + animation.offsetY;
        if (
            x < left ||
            x > left + animation.width ||
            probeY < top ||
            probeY > top + animation.height
        )
            continue;
        const priority =
            tables.selectionPriorities[lemming.stateId] + (hasPermanentSkill(lemming) ? 1 : 0);
        if (!Number.isInteger(priority) || priority < 0 || priority >= candidates.length)
            throw new RangeError(`Unknown selection priority for state ${lemming.stateId}`);
        candidates[priority] = lemming;
        // The DOS routine reuses its Y comparison value after a hit (PROCESS:bb30).
        // Preserve that behavior: overlapping actors are not simply sorted by priority.
        probeY = priority * 2;
    }
    return candidates.reverse().filter(Boolean);
}
