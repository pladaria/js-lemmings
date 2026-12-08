/** VGA:029d uses the artist-supplied L2BS colors, two pixels per 16x8 terrain block. */
export function createLevelOverview(world) {
    const { bounds, dimensions, cells } = world.level;
    const width = (bounds.right + 320 - bounds.left) >> 3;
    const height = (bounds.bottom + 160 - bounds.top) >> 3;
    const pixels = new Uint8Array(width * height);
    const left = (bounds.left + 16) >> 4;
    const top = (bounds.top + 16) >> 3;
    const columns = dimensions.width >> 4;
    for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
            const cell = cells[(top + y) * columns + left + (x >> 1)];
            pixels[y * width + x] = (world.style.smallBlocks[cell.block * 2 + (x & 1)] + 128) & 255;
        }
    return { width, height, pixels };
}
