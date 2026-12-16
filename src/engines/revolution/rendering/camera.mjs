// Camera setup in 0045c67c, 0047ae81 and 0045caa3 of the patched game.
const VERTICAL_FOV = 19.03;
export const PITCH = 0.03135770272046 * 2 * Math.PI;
export const VIEW_DISTANCE = 377.516;
export const VIEW_HEIGHT = 96 + 17.392;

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
