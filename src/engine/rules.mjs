/** Simulation constants recovered from the VGA gameplay routines. */
export const RULES = Object.freeze({
    ticksPerSecond: 17,
    ticksPerDisplayedSecond: 17,
    entranceOpeningTick: 35,
    firstReleaseDelay: 20,
    minimumReleaseInterval: 4,
    bombCountdownTicks: 79,
    fatalFallDistance: 60,
    fallPixelsPerTick: 3,
    leftBoundary: 16,
    rightBoundary: 1664,
    minimumViewX: 16,
    maximumViewX: 1280,
    deathBoundaryY: 164,
});
export function releaseInterval(rate) {
    return RULES.minimumReleaseInterval + Math.floor((99 - rate) / 2);
}
