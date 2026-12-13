function outside(x, y, width, height) {
    return (
        Number(x < 0) |
        (Number(y < 0) << 1) |
        (Number(x >= width) << 2) |
        (Number(y >= height) << 3)
    );
}

/** Original clipped lines rasterize from top to bottom and round midpoint ties forward. */
export function drawFrontendLine(target, [startX, startY, endX, endY], color) {
    for (;;) {
        let startCode = outside(startX, startY, target.width, target.height);
        const endCode = outside(endX, endY, target.width, target.height);
        if (!(startCode | endCode)) break;
        if (startCode & endCode) return;
        if (!startCode) {
            [startX, endX] = [endX, startX];
            [startY, endY] = [endY, startY];
            startCode = endCode;
        }
        if (startCode & 1) {
            startY += Math.trunc(((endY - startY) * -startX) / (endX - startX));
            startX = 0;
        } else if (startCode & 2) {
            startX += Math.trunc(((endX - startX) * -startY) / (endY - startY));
            startY = 0;
        } else if (startCode & 4) {
            startY += Math.trunc(((endY - startY) * (target.width - 1 - startX)) / (endX - startX));
            startX = target.width - 1;
        } else {
            startX += Math.trunc(
                ((endX - startX) * (target.height - 1 - startY)) / (endY - startY),
            );
            startY = target.height - 1;
        }
    }
    if (endY < startY) {
        [startX, endX] = [endX, startX];
        [startY, endY] = [endY, startY];
    }
    const dx = Math.abs(endX - startX),
        dy = endY - startY,
        stepX = endX < startX ? -1 : 1,
        horizontal = dx >= dy,
        length = horizontal ? dx : dy,
        minor = horizontal ? dy : dx;
    let error = minor * 2 - length;
    for (let distance = 0; distance <= length; distance++) {
        target.pixels[startY * target.width + startX] = color;
        if (error >= 0) {
            if (horizontal) startY++;
            else startX += stepX;
            error -= length * 2;
        }
        if (horizontal) startX += stepX;
        else startY++;
        error += minor * 2;
    }
}
