import { ActorSound, ProjectileSound } from "../audio/cues.mjs";
import { COLLISION_CELL_HEIGHT, COLLISION_CELL_WIDTH, CollisionField } from "../collision.mjs";

// Original grenade velocities use 1/1024 pixel units; movement rounds each update.
const VELOCITY_SHIFT = 10;
const GRAVITY = 256;
const TERMINAL_SPEED = 4096;
const REST_THRESHOLD = 1024;
const BOUNCE_LIFT = 384;
const word = (value) => (value << 16) >> 16;

function scanColumn(map, column, row, height, bottomFirst, mask) {
    for (let offset = 0; offset < height; offset++) {
        const candidate = row + (bottomFirst ? height - offset - 1 : offset);
        if (map.cell(column, candidate) & mask) return candidate;
    }
    return -1;
}

function probe(map, x, y, bottomFirst, mask = CollisionField.SOLID) {
    const column = Math.floor(x / COLLISION_CELL_WIDTH);
    const row = Math.floor(y / COLLISION_CELL_HEIGHT);
    const height = 2 + (y & 1);
    const first = scanColumn(map, column, row, height, bottomFirst, mask);
    if ((x & 7) <= 4) return { row: first, column, clearLeft: false, clearRight: false };
    const second = scanColumn(map, column + 1, row, height, bottomFirst, mask);
    // Upward scans choose the lowest solid cell; downward scans choose the highest.
    const selectSecond = bottomFirst
        ? second >= first
        : first < 0 || (second >= 0 && second <= first);
    return {
        row: selectSecond ? second : first,
        column: column + Number(selectSecond),
        clearLeft: first < 0,
        clearRight: second < 0,
    };
}

function bounceHorizontal(grenade, sound) {
    grenade.velocityX = word(-grenade.velocityX);
    grenade.velocityX = word(grenade.velocityX - (grenade.velocityX >> 3));
    sound?.(ProjectileSound.GRENADE_BOUNCE);
}

function bounceVertical(grenade, sound) {
    grenade.velocityY = word(-grenade.velocityY);
    grenade.velocityY = word(grenade.velocityY - (grenade.velocityY >> 2));
    if (grenade.velocityY < 0) {
        if (grenade.velocityY < -BOUNCE_LIFT) grenade.velocityY += BOUNCE_LIFT;
        if (Math.abs(grenade.velocityY) < REST_THRESHOLD) grenade.velocityY = 0;
    }
    grenade.velocityX = word(grenade.velocityX - (grenade.velocityX >> 3));
    if (Math.abs(grenade.velocityX) < REST_THRESHOLD) grenade.velocityX = 0;
    if (Math.abs(grenade.velocityY) >= 512) sound?.(ProjectileSound.GRENADE_BOUNCE);
}

function collide(grenade, map, sound) {
    const upward = grenade.velocityY < 0;
    const previousY = grenade.y;
    const contact = probe(map, grenade.x, grenade.y, upward);
    if (contact.row >= 0) {
        grenade.y = word((contact.row + (upward ? 1 : -2)) * COLLISION_CELL_HEIGHT);
        const next = probe(map, grenade.x, grenade.y, upward);
        if (next.row < 0) bounceVertical(grenade, sound);
        else {
            const leftward = grenade.velocityX < 0;
            grenade.x = word((grenade.x & ~7) + (leftward ? 8 : 4));
            if (leftward ? contact.clearRight : contact.clearLeft) grenade.y = previousY;
            else bounceVertical(grenade);
            bounceHorizontal(grenade, sound);
        }
        return;
    }
    const column = Math.floor(grenade.x / COLLISION_CELL_WIDTH);
    const row = Math.floor(grenade.y / COLLISION_CELL_HEIGHT);
    if (!(grenade.y & 1)) {
        const verticalNeighbor = row + (upward ? -1 : 2);
        if (
            map.cell(column, verticalNeighbor) & CollisionField.SOLID ||
            ((grenade.x & 7) > 4 && map.cell(column + 1, verticalNeighbor) & CollisionField.SOLID)
        )
            bounceVertical(grenade, sound);
    }
    const leftward = grenade.velocityX < 0;
    if ((grenade.x & 7) !== (leftward ? 0 : 4)) return;
    const side = column + (leftward ? -1 : 1);
    if (scanColumn(map, side, row, 2 + (grenade.y & 1), true, CollisionField.SOLID) >= 0)
        bounceHorizontal(grenade, sound);
}

/** Overlay 2:e5c1/e620/e6f2/e7e7/e8da: ballistic motion, contact damping and water. */
export function advanceGrenade(grenade, map, sound) {
    if (grenade.velocityY > 0 && grenade.velocityY <= 16)
        grenade.velocityX = word(grenade.velocityX - 16);
    else if (grenade.velocityY < 0 && grenade.velocityY >= -16)
        grenade.velocityX = word(grenade.velocityX + 16);
    if (grenade.velocityY < TERMINAL_SPEED) grenade.velocityY += GRAVITY;
    if (grenade.velocityX > 0 && grenade.velocityX <= 16) grenade.velocityX -= 16;
    else if (grenade.velocityX < 0 && grenade.velocityX >= -16) grenade.velocityX += 16;
    grenade.x = word(grenade.x + (grenade.velocityX >> VELOCITY_SHIFT));
    grenade.y = word(grenade.y + (grenade.velocityY >> VELOCITY_SHIFT));
    collide(grenade, map, sound);
    if (probe(map, grenade.x, grenade.y, true, CollisionField.WATER).row >= 0) {
        sound?.(ActorSound.WATER_ENTRY);
        return false;
    }
    return (
        grenade.x >= -3 &&
        grenade.x < map.width * COLLISION_CELL_WIDTH &&
        grenade.y < map.height * COLLISION_CELL_HEIGHT
    );
}
