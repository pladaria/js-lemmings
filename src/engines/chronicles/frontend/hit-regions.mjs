/** Original 0fcd:4883 tests the integer span between the polygon's two scanline edges. */
export function pointInRegion(point, polygon) {
    if (!point) return false;
    const px = Math.floor(point.x),
        py = Math.floor(point.y);
    // The original right-edge comparison subtracts one using an unsigned word. This excludes
    // x=0 even from polygons that reach the left edge, including the map-return buttons.
    if (px <= 0) return false;
    let left = Infinity,
        right = -Infinity;
    for (let index = 0, previous = polygon.length - 2; index < polygon.length; index += 2) {
        const x = polygon[index],
            y = polygon[index + 1],
            oldX = polygon[previous],
            oldY = polygon[previous + 1];
        if (py >= Math.min(y, oldY) && py <= Math.max(y, oldY)) {
            if (y === oldY) {
                left = Math.min(left, x, oldX);
                right = Math.max(right, x, oldX);
            } else {
                // The DOS library rounds both edge intersections upward to integer pixels.
                const edge = Math.ceil(x + ((oldX - x) * (py - y)) / (oldY - y));
                left = Math.min(left, edge);
                right = Math.max(right, edge);
            }
        }
        previous = index;
    }
    return px >= left && px <= right;
}
