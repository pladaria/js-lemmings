import { COLUMNS, ROWS } from "./resources/level.mjs";
import { VIEW_DISTANCE, VIEW_HEIGHT, perspective, projectPoint } from "./rendering/camera.mjs";

export const CursorMode = Object.freeze({ FIXED: 0, DEAD_ZONE: 1, FREE: 2 });
const clamp = (x, low, high) => Math.max(low, Math.min(x, high));

// 00453149 tracks a point on the cylinder. Fixed mode follows every
// movement. In dead zone mode only the excess moves the camera.
export function followCursor(camera, mode, rect, previous, movementX, movementY) {
    const zoomed = camera.distance < VIEW_DISTANCE;
    const units = 480 / rect.height;
    const limit = mode === CursorMode.FIXED ? 0 : zoomed ? 12 : 20;
    const relative = (previous?.offset ?? 0) + (movementX * units * 10) / 24;
    const offset = clamp(relative, -limit, limit);
    camera.column = (((camera.column + relative - offset) % COLUMNS) + COLUMNS) % COLUMNS;
    const row = clamp((previous?.row ?? ROWS / 2) - (movementY * units * 12) / 24, 0, ROWS);
    const margin = mode === CursorMode.FIXED ? 0 : 30 / ROWS;
    const center = clamp(previous?.center ?? row, row - (ROWS - row) * margin, row + row * margin);
    camera.height = zoomed ? -10.5 + (58 * center) / ROWS : 0;

    return projectCursor(camera, rect, { offset, row, center });
}

// Keep the cursor on its world position while the camera catches up with the zoom target.
export function projectCursor(camera, rect, { offset, row, center }, rotation = 0) {
    const units = 480 / rect.height;
    const angle = ((offset + rotation) * 2 * Math.PI) / COLUMNS;
    const eye = camera.height + (VIEW_HEIGHT * camera.distance) / VIEW_DISTANCE;
    const view = projectPoint(
        -60 * Math.sin(angle),
        row,
        60 * Math.cos(angle),
        0,
        eye,
        camera.distance,
    );
    const focal = perspective(1, 1)[1] * 240;
    const dx = (focal * view.side) / view.depth;
    const dy = 240 - (focal * view.vertical) / view.depth;
    return {
        offset,
        row,
        center,
        dx,
        dy,
        x: rect.left + rect.width / 2 + dx / units,
        y: rect.top + dy / units,
    };
}
