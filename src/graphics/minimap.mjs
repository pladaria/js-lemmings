import { RULES } from "../engine/rules.mjs";

/** Original HUD geometry, with viewport travel fitted to both camera limits. */
export const MINIMAP = Object.freeze({
    x: 208,
    y: 178,
    width: 104,
    height: 20,
    scaleX: 16,
    scaleY: 8,
    viewportWidth: 24,
});

const VIEW_TRAVEL = RULES.maximumViewX - RULES.minimumViewX;
const MAP_TRAVEL = MINIMAP.width - MINIMAP.viewportWidth;
const CAMERA_SCALE = VIEW_TRAVEL / MAP_TRAVEL;

export const MINIMAP_CENTER_OFFSET = (MINIMAP.viewportWidth * CAMERA_SCALE) / 2;
export const minimapCameraX = (x) => RULES.minimumViewX + (x - MINIMAP.x) * CAMERA_SCALE;
export function minimapViewportX(view) {
    const position = Math.max(0, Math.min(1, (view - RULES.minimumViewX) / VIEW_TRAVEL));
    return MINIMAP.x + Math.round(position * MAP_TRAVEL);
}
