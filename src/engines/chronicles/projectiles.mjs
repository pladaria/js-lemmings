import { COLLISION_CELL_HEIGHT, COLLISION_CELL_WIDTH, CollisionField } from "./collision.mjs";

import { ActorSound, ProjectileSound } from "./audio/cues.mjs";
import { advanceGrenade } from "./physics/grenades.mjs";
import { ChroniclesRegionUpdates } from "./region-updates.mjs";

export const ProjectileKind = Object.freeze({
    HADOKEN: "hadoken",
    BOMB: "bomb",
    GRENADE: "grenade",
});
export const ProjectilePhase = Object.freeze({ FUSE: "fuse", FLASH: "flash", BLAST: "blast" });
const Sprite = Object.freeze({
    HADOKEN_RIGHT: 0x4c9,
    HADOKEN_LEFT: 0x4cc,
    BOMB_FIRST: 59,
    BOMB_LAST: 61,
    GRENADE: 64,
    BLAST_FIRST: 55,
    BLAST_LAST: 58,
});
const GRENADE_FUSE = 160;
const GRENADE_INITIAL_SPEED = 4096;
const MAX_PROJECTILES = 20;
const HADOKEN_SPEED = 4;
const HADOKEN_ANIMATION_DELAY = 2;
const HADOKEN_HEIGHT_CELLS = 7;
const HADOKEN_LEFT_BOUNDARY = -13;
const BOMB_FUSE = 100;
const BOMB_ANIMATION_DELAY = 3;
const EXPLOSION_FLASH_UPDATES = 3;
const EXPLOSION_BLAST_UPDATES = 2;
const word = (value) => (value << 16) >> 16;

/** Projectiles keep their own update order, independent of lemming motion and rendering. */
export class ChroniclesProjectiles {
    constructor() {
        this.active = [];
    }

    fireHadoken(x, y, direction) {
        if (this.active.length === MAX_PROJECTILES) return null;
        const projectile = {
            kind: ProjectileKind.HADOKEN,
            x: word(x),
            y: word(y),
            direction,
            sprite: direction > 0 ? Sprite.HADOKEN_RIGHT : Sprite.HADOKEN_LEFT,
            anchorX: direction > 0 ? 2 : 1,
            anchorY: 2,
            animationFrame: 0,
            animationDirection: 1,
            animationRemaining: HADOKEN_ANIMATION_DELAY,
            velocityX: direction * HADOKEN_SPEED,
            impact: false,
            removed: false,
        };
        this.active.push(projectile);
        return projectile;
    }

    plantBomb(x, y) {
        if (this.active.length === MAX_PROJECTILES) return null;
        const bomb = {
            kind: ProjectileKind.BOMB,
            x: word(x),
            y: word(y),
            sprite: Sprite.BOMB_FIRST,
            anchorX: 4,
            anchorY: 0,
            phase: ProjectilePhase.FUSE,
            timer: BOMB_FUSE,
            animationRemaining: BOMB_ANIMATION_DELAY,
            waterDepth: 0,
            removed: false,
        };
        this.active.push(bomb);
        return bomb;
    }

    /** Overlay 2:eb7f starts the nuke flash immediately, without a fuse. */
    explodeNow(x, y, sound) {
        const bomb = this.plantBomb(x, y);
        if (!bomb) return null;
        bomb.phase = ProjectilePhase.FLASH;
        bomb.timer = EXPLOSION_FLASH_UPDATES;
        sound?.(ProjectileSound.EXPLOSION);
        return bomb;
    }

    throwGrenade(x, y, direction) {
        if (this.active.length === MAX_PROJECTILES) return null;
        const grenade = {
            kind: ProjectileKind.GRENADE,
            x: word(x),
            y: word(y),
            sprite: Sprite.GRENADE,
            anchorX: 2,
            anchorY: 0,
            phase: ProjectilePhase.FUSE,
            timer: GRENADE_FUSE,
            animationRemaining: BOMB_ANIMATION_DELAY,
            velocityX: direction * GRENADE_INITIAL_SPEED,
            velocityY: -GRENADE_INITIAL_SPEED,
            waterDepth: 0,
            removed: false,
        };
        this.active.push(grenade);
        return grenade;
    }

    remove(projectile) {
        projectile.removed = true;
        this.active.splice(this.active.indexOf(projectile), 1);
    }

    step(collisions, options = {}) {
        const { hitCreature = null } = options;
        for (const projectile of [...this.active]) {
            if (projectile.kind !== ProjectileKind.HADOKEN) {
                this.stepExplosive(projectile, collisions, options);
                continue;
            }
            if (projectile.impact) {
                this.remove(projectile);
                continue;
            }
            if (--projectile.animationRemaining === 0) {
                if (projectile.animationFrame === 0) {
                    projectile.animationFrame = 1;
                    projectile.animationDirection = 1;
                } else if (projectile.animationFrame === 2) {
                    projectile.animationFrame = 1;
                    projectile.animationDirection = -1;
                } else projectile.animationFrame += projectile.animationDirection;
                projectile.sprite =
                    (projectile.direction > 0 ? Sprite.HADOKEN_RIGHT : Sprite.HADOKEN_LEFT) +
                    projectile.animationFrame;
                projectile.animationRemaining = HADOKEN_ANIMATION_DELAY;
            }
            projectile.x = word(projectile.x + projectile.velocityX);
            const edge = projectile.x + (projectile.direction > 0 ? 10 : 0);
            let column = edge >> 3;
            const row = Math.floor(projectile.y / COLLISION_CELL_HEIGHT);
            const first = this.firstSolidRow(collisions, column, row);
            let contact = first;
            if ((edge & 7) > 4) {
                const second = this.firstSolidRow(collisions, column + 1, row);
                // Equal contacts select the second column, as in the original two-column probe.
                if (second >= 0 && (first < 0 || second <= first)) {
                    column++;
                    contact = second;
                }
            }
            if (contact >= 0) {
                projectile.x = word(
                    projectile.direction > 0
                        ? (column - 2) * COLLISION_CELL_WIDTH + 3
                        : (column + 1) * COLLISION_CELL_WIDTH,
                );
                projectile.impact = true;
            }
            if (
                projectile.direction > 0
                    ? projectile.x > collisions.width * COLLISION_CELL_WIDTH
                    : projectile.x < HADOKEN_LEFT_BOUNDARY
            )
                projectile.impact = true;
            if (hitCreature?.(projectile)) projectile.impact = true;
        }
    }

    stepExplosive(bomb, collisions, { sound = null, onExplosion = null, regions = null } = {}) {
        if (bomb.phase !== ProjectilePhase.FUSE) {
            if (
                (bomb.sprite >= Sprite.BOMB_FIRST && bomb.sprite <= Sprite.BOMB_LAST) ||
                bomb.sprite === Sprite.GRENADE
            ) {
                bomb.sprite = Sprite.BLAST_FIRST;
                bomb.anchorX = 17;
                bomb.anchorY = 11;
            } else if (bomb.sprite >= Sprite.BLAST_FIRST && bomb.sprite < Sprite.BLAST_LAST)
                bomb.sprite++;
            if (--bomb.timer) return;
            if (bomb.phase === ProjectilePhase.BLAST) {
                this.remove(bomb);
                return;
            }
            bomb.phase = ProjectilePhase.BLAST;
            bomb.timer = EXPLOSION_BLAST_UPDATES;
            onExplosion?.(bomb);
            (regions ?? new ChroniclesRegionUpdates(collisions)).eraseExplosionCrater(
                bomb.x,
                bomb.y,
            );
            return;
        }
        if (--bomb.timer === 0) {
            bomb.phase = ProjectilePhase.FLASH;
            bomb.timer = EXPLOSION_FLASH_UPDATES;
            sound?.(ProjectileSound.EXPLOSION);
            return;
        }
        if (bomb.kind === ProjectileKind.GRENADE) {
            if (!advanceGrenade(bomb, collisions, sound)) this.remove(bomb);
            return;
        }
        if (bomb.timer === 99 || bomb.timer % 10 === 0) sound?.(ProjectileSound.FUSE);
        if (--bomb.animationRemaining === 0) {
            bomb.sprite = bomb.sprite === Sprite.BOMB_LAST ? Sprite.BOMB_FIRST : bomb.sprite + 1;
            bomb.animationRemaining = BOMB_ANIMATION_DELAY;
        }
        const fields = collisions.at(bomb.x, bomb.y + 8);
        if (fields & CollisionField.SOLID) return;
        bomb.y = word(bomb.y + 2);
        if ((bomb.y & 65535) >= collisions.height * COLLISION_CELL_HEIGHT) {
            this.remove(bomb);
            return;
        }
        if (fields & CollisionField.WATER) {
            if (!bomb.waterDepth) sound?.(ActorSound.WATER_ENTRY);
            bomb.waterDepth += 2;
            if (bomb.waterDepth === 8) this.remove(bomb);
        }
    }

    firstSolidRow(collisions, column, row) {
        for (let offset = 0; offset < HADOKEN_HEIGHT_CELLS; offset++)
            if (collisions.cell(column, row + offset) & CollisionField.SOLID) return row + offset;
        return -1;
    }
}
