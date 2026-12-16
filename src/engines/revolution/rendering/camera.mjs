import { COLUMNS } from "../resources/level.mjs";

// Camera setup in 0045c67c, 0047ae81 and 0045caa3 of the patched game.
const VERTICAL_FOV = 19.03;
export const PITCH = 0.03135770272046 * 2 * Math.PI;
export const VIEW_DISTANCE = 377.516;
export const VIEW_HEIGHT = 96 + 17.392;
export const ENTRY_TURN_END = 3;
export const ENTRY_END = ENTRY_TURN_END + 0.5 + 1;

// 0045caa3 adds the entrance motion to the player's current view. The camera
// moves along Z only, so cancel the extra height normally derived from zoom.
export function entryView(camera, seconds) {
    if (seconds >= ENTRY_TURN_END) return camera;
    const pullback = 350 * Math.max(0, 1 - seconds / 2) ** 2;
    const t = Math.max(0, (seconds - 1) / 2);
    const turns = t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2;
    return {
        column: (camera.column + turns * COLUMNS) % COLUMNS,
        distance: camera.distance + pullback,
        height: camera.height - (pullback * VIEW_HEIGHT) / VIEW_DISTANCE,
    };
}

export function perspective(width, height) {
    const focalLength = 1 / Math.tan((VERTICAL_FOV * Math.PI) / 360);
    return [(focalLength * height) / width, focalLength];
}

export function projectPoint(x, y, z, angle, eye, distance) {
    const forward = z * Math.cos(angle) - x * Math.sin(angle);
    const side = -x * Math.cos(angle) - z * Math.sin(angle);
    const depth = (distance - forward) * Math.cos(PITCH) - (y - eye) * Math.sin(PITCH);
    const vertical = (y - eye) * Math.cos(PITCH) + (distance - forward) * Math.sin(PITCH);
    return { forward, side, depth, vertical };
}
