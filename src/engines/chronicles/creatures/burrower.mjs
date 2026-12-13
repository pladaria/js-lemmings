import { CreatureSound } from "../audio/cues.mjs";
import { CollisionField } from "../collision.mjs";
import { CreaturePose as Pose } from "../creature-states.mjs";
import {
    probeCreatureColumn,
    creatureSupportDepth,
    creatureCellMatches,
} from "../physics/creature-probes.mjs";

const HARD_MATERIAL = CollisionField.STEEL | CollisionField.BUILT;
const BURROW_GRACE_STEPS = 3;
const rightInner = new Set([
    Pose.BURROWER_RIGHT_ALT,
    Pose.BURROWER_UP_2_RIGHT_ALT,
    Pose.BURROWER_UP_4_RIGHT_ALT,
    Pose.BURROWER_DOWN_2_RIGHT_ALT,
    Pose.BURROWER_DOWN_4_RIGHT_ALT,
    Pose.BURROWER_SURFACE_LEFT,
    Pose.BURROWER_FALL_RIGHT,
    Pose.BURROWER_FALL_LAST_RIGHT,
]);
const rightOuter = new Set([
    Pose.BURROWER_RIGHT,
    Pose.BURROWER_UP_2_RIGHT,
    Pose.BURROWER_UP_4_RIGHT,
    Pose.BURROWER_DOWN_2_RIGHT,
    Pose.BURROWER_DOWN_4_RIGHT,
    Pose.BURROWER_TURN_RIGHT,
]);
const leftInner = new Set([
    Pose.BURROWER_LEFT,
    Pose.BURROWER_UP_2_LEFT,
    Pose.BURROWER_UP_4_LEFT,
    Pose.BURROWER_DOWN_2_LEFT,
    Pose.BURROWER_DOWN_4_LEFT,
    Pose.BURROWER_SURFACE_RIGHT,
    Pose.BURROWER_FALL_LEFT,
    Pose.BURROWER_FALL_LAST_LEFT,
]);
const leftOuter = new Set([
    Pose.BURROWER_LEFT_ALT,
    Pose.BURROWER_UP_2_LEFT_ALT,
    Pose.BURROWER_UP_4_LEFT_ALT,
    Pose.BURROWER_DOWN_2_LEFT_ALT,
    Pose.BURROWER_DOWN_4_LEFT_ALT,
    Pose.BURROWER_TURN_LEFT,
]);
const digPatterns = new Map([
    [Pose.BURROWER_DIG_DOWN_RIGHT, { right: true, up: false, pause: false }],
    [Pose.BURROWER_DIG_DOWN_PAUSE_RIGHT, { right: true, up: false, pause: true }],
    [Pose.BURROWER_DIG_DOWN_LEFT, { right: false, up: false, pause: false }],
    [Pose.BURROWER_DIG_DOWN_PAUSE_LEFT, { right: false, up: false, pause: true }],
    [Pose.BURROWER_DIG_UP_RIGHT, { right: true, up: true, pause: false }],
    [Pose.BURROWER_DIG_UP_PAUSE_RIGHT, { right: true, up: true, pause: true }],
    [Pose.BURROWER_DIG_UP_LEFT, { right: false, up: true, pause: false }],
    [Pose.BURROWER_DIG_UP_PAUSE_LEFT, { right: false, up: true, pause: true }],
]);
const diggingPose = (right, up, pause) =>
    right
        ? up
            ? pause
                ? Pose.BURROWER_DIG_UP_PAUSE_RIGHT
                : Pose.BURROWER_DIG_UP_RIGHT
            : pause
              ? Pose.BURROWER_DIG_DOWN_PAUSE_RIGHT
              : Pose.BURROWER_DIG_DOWN_RIGHT
        : up
          ? pause
              ? Pose.BURROWER_DIG_UP_PAUSE_LEFT
              : Pose.BURROWER_DIG_UP_LEFT
          : pause
            ? Pose.BURROWER_DIG_DOWN_PAUSE_LEFT
            : Pose.BURROWER_DIG_DOWN_LEFT;

function patrol(creature, world, right, outer) {
    const { collisions } = world;
    const cell = (column, row, mask) =>
        creatureCellMatches(creature, collisions, column, row, mask);
    if ([0, 1].some((column) => cell(column, -1, CollisionField.WATER))) {
        creature.pose = right ? Pose.BURROWER_DROWN_RIGHT : Pose.BURROWER_DROWN_LEFT;
        world.playEffect(CreatureSound.WATER);
        return;
    }
    const foot = right ? 1 : 0;
    const supported = outer
        ? [0, 1].some((column) => cell(column, 1, CollisionField.SOLID))
        : cell(foot, 1, CollisionField.SOLID);
    if (!supported) {
        const last = outer
            ? [0, 1].some((column) => cell(column, 2, CollisionField.SOLID))
            : cell(foot, 2, CollisionField.SOLID);
        creature.pose = last
            ? right
                ? Pose.BURROWER_FALL_LAST_RIGHT
                : Pose.BURROWER_FALL_LAST_LEFT
            : right
              ? Pose.BURROWER_FALL_RIGHT
              : Pose.BURROWER_FALL_LEFT;
        return;
    }
    if (cell(foot, 1, CollisionField.CRUMBLING))
        world.contactSupport(creature.origin.x + foot * 8, creature.origin.y + 2);
    const ahead = right ? 2 : -1;
    const depth = creatureSupportDepth(
        creature,
        collisions,
        ahead,
        -1,
        2,
        -3,
        CollisionField.SOLID,
    );
    const clear = probeCreatureColumn(
        creature,
        collisions,
        ahead,
        -8 - depth,
        9,
        CollisionField.SOLID,
    ).clear;
    const turn = right
        ? outer
            ? Pose.BURROWER_SURFACE_RIGHT
            : Pose.BURROWER_TURN_LEFT
        : outer
          ? Pose.BURROWER_SURFACE_LEFT
          : Pose.BURROWER_TURN_RIGHT;
    if (!clear) {
        const hard = !probeCreatureColumn(creature, collisions, ahead, -8, 9, HARD_MATERIAL).clear;
        creature.pose = !hard ? turn : right ? Pose.BURROWER_BEGIN_RIGHT : Pose.BURROWER_BEGIN_LEFT;
        if (hard) creature.burrowRemaining = 0;
        return;
    }
    const rightPhases = outer
        ? [
              Pose.BURROWER_DOWN_4_RIGHT_ALT,
              Pose.BURROWER_DOWN_2_RIGHT_ALT,
              Pose.BURROWER_RIGHT_ALT,
              Pose.BURROWER_UP_2_RIGHT_ALT,
              Pose.BURROWER_UP_4_RIGHT_ALT,
          ]
        : [
              Pose.BURROWER_DOWN_4_RIGHT,
              Pose.BURROWER_DOWN_2_RIGHT,
              Pose.BURROWER_RIGHT,
              Pose.BURROWER_UP_2_RIGHT,
              Pose.BURROWER_UP_4_RIGHT,
          ];
    const leftPhases = outer
        ? [
              Pose.BURROWER_DOWN_4_LEFT,
              Pose.BURROWER_DOWN_2_LEFT,
              Pose.BURROWER_LEFT,
              Pose.BURROWER_UP_2_LEFT,
              Pose.BURROWER_UP_4_LEFT,
          ]
        : [
              Pose.BURROWER_DOWN_4_LEFT_ALT,
              Pose.BURROWER_DOWN_2_LEFT_ALT,
              Pose.BURROWER_LEFT_ALT,
              Pose.BURROWER_UP_2_LEFT_ALT,
              Pose.BURROWER_UP_4_LEFT_ALT,
          ];
    creature.pose =
        depth >= -2 && depth <= 2 ? (right ? rightPhases : leftPhases)[depth + 2] : turn;
}

function beginBurrow(creature, world, right) {
    const canDig = (row) =>
        [0, 1].every(
            (column) =>
                probeCreatureColumn(creature, world.collisions, column, row, 9, HARD_MATERIAL)
                    .clear,
        ) &&
        [0, 1].every(
            (column) =>
                !probeCreatureColumn(
                    creature,
                    world.collisions,
                    column,
                    row,
                    9,
                    CollisionField.SOLID,
                ).clear,
        );
    if (canDig(-7)) creature.pose = diggingPose(!right, false, true);
    else if (canDig(-9)) creature.pose = diggingPose(!right, true, false);
    else {
        creature.pose = right ? Pose.BURROWER_SURFACE_RIGHT : Pose.BURROWER_SURFACE_LEFT;
        return;
    }
    world.playEffect(CreatureSound.BURROW);
}

function burrow(creature, world, { right, up, pause }) {
    for (const column of [0, 1])
        world.regionUpdates.removeTerrainColumn(
            creature.origin.x + column * 8,
            creature.origin.y - 16,
            9,
        );
    const row = up ? -9 : -7;
    // The left-facing stationary downstroke uniquely checks columns zero and one.
    const soilColumns = right ? [1, 2] : !up && pause ? [0, 1] : [0, -1];
    let last;
    const soil = soilColumns.some((column) => {
        last = probeCreatureColumn(
            creature,
            world.collisions,
            column,
            row,
            10,
            CollisionField.SOLID,
        );
        return !last.clear;
    });
    const exit = right ? Pose.BURROWER_SURFACE_LEFT : Pose.BURROWER_SURFACE_RIGHT;
    const continuation = diggingPose(right, up, !pause);
    if (!soil) {
        creature.burrowRemaining = ((creature.burrowRemaining - 1) << 16) >> 16;
        const exhausted =
            right && !up ? creature.burrowRemaining < 1 : creature.burrowRemaining === 0;
        creature.pose = exhausted && !last.outside ? exit : continuation;
        return;
    }
    creature.burrowRemaining = BURROW_GRACE_STEPS;
    const columns = right ? [1, 2] : [0, -1];
    const hardClear = (probeColumns, probeRow) =>
        probeColumns.every(
            (column) =>
                probeCreatureColumn(creature, world.collisions, column, probeRow, 9, HARD_MATERIAL)
                    .clear,
        );
    if (hardClear(columns, row)) creature.pose = continuation;
    else if (hardClear(columns, up ? -7 : -9)) creature.pose = diggingPose(right, !up, !pause);
    else if (hardClear(right ? [0, -1] : [1, 2], row))
        creature.pose = diggingPose(!right, up, !pause);
    else creature.pose = exit;
}

/** Original 9a69..ac07: alternating gait, protected materials and eight burrowing phases. */
export function advanceBurrower(creature, world) {
    const pose = creature.pose;
    if (rightInner.has(pose) || rightOuter.has(pose))
        patrol(creature, world, true, rightOuter.has(pose));
    else if (leftInner.has(pose) || leftOuter.has(pose))
        patrol(creature, world, false, leftOuter.has(pose));
    else if (pose === Pose.BURROWER_BEGIN_RIGHT || pose === Pose.BURROWER_BEGIN_LEFT)
        beginBurrow(creature, world, pose === Pose.BURROWER_BEGIN_RIGHT);
    else if (digPatterns.has(pose)) burrow(creature, world, digPatterns.get(pose));
    else if (
        [Pose.BURROWER_DROWN_RIGHT, Pose.BURROWER_DROWN_LEFT, Pose.BURROWER_DEATH].includes(pose)
    )
        creature.pose = Pose.FINISH;
}
