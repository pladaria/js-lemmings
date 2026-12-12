import {
    COLLISION_CELL_HEIGHT,
    COLLISION_CELL_WIDTH,
    CollisionProbe,
    ProbeStatus,
} from "../collision.mjs";
import { FallingMotion, LemmingPose, LemmingState, MotionCategory } from "../lemming-states.mjs";

export const FATAL_FALL_COUNTER = 39;

const UMBRELLA_FALL_COUNTER = 6;
const UMBRELLA_CLEARANCE_REGIONS = 18;
const UMBRELLA_CLEARANCE_MASK = 0x08200088;

function umbrellaHasClearance(collisions, x, y) {
    if (
        x < 0 ||
        y < 0 ||
        x >= collisions.width * COLLISION_CELL_WIDTH ||
        y >= collisions.height * COLLISION_CELL_HEIGHT
    )
        return true;
    for (let region = 0; region < UMBRELLA_CLEARANCE_REGIONS; region++)
        if (collisions.at(x, y + region * COLLISION_CELL_HEIGHT) & UMBRELLA_CLEARANCE_MASK)
            return false;
    return true;
}

/** Overlay 2:d181. Choose the next fall motion at a clip boundary, before advancing its frames. */
export function chooseFallingMotion(lemming, collisions) {
    const { x, y } = lemming.origin;
    const result = {
        state: lemming.state,
        category: lemming.motion.category,
        falling: lemming.fall.active,
        depth: lemming.fall.probeDepth,
    };
    const water = collisions.probeColumn(x, y - 4, CollisionProbe.WATER);
    if (water.status !== ProbeStatus.CLEAR) {
        if (water.occupancy === 1 || water.occupancy === 3) {
            if (lemming.motion.category === MotionCategory.FALLING)
                return { ...result, motion: FallingMotion.LAST_DROP };
            if (lemming.motion.pose === LemmingPose.JUMP_FALL)
                return {
                    ...result,
                    motion: FallingMotion.JUMP_WATER_ENTRY,
                    category: MotionCategory.JUMPING,
                    falling: false,
                };
            return { ...result, motion: FallingMotion.WATER_ENTRY };
        }
        return {
            ...result,
            state: LemmingState.IN_WATER,
            motion: FallingMotion.JUMP_WATER_ENTRY,
            falling: false,
        };
    }

    const below = collisions.probeColumn(x, y + 2, CollisionProbe.FALLING_SUPPORT);
    // The top sample occupies bit three; its distance from the feet is zero regions.
    const distance = below.occupancy ? 4 - (32 - Math.clz32(below.occupancy)) : 4;
    result.depth = distance;
    if (
        lemming.abilities.umbrella &&
        lemming.fall.counter >= UMBRELLA_FALL_COUNTER &&
        umbrellaHasClearance(collisions, x, y + 2)
    )
        return { ...result, motion: FallingMotion.OPEN_UMBRELLA };
    if (distance === 0) return { ...result, motion: FallingMotion.LAND };
    if (distance === 1) return { ...result, motion: FallingMotion.LAST_DROP, falling: true };
    return { ...result, motion: FallingMotion.DROP, depth: 2 };
}
