import { LemmingPose, MotionCategory } from "../lemming-states.mjs";
import { ToolDirection } from "../tool-selection.mjs";

// Original LEMDATA3 record offsets. Rows are right/left; columns are alternating foot phases.
const walking = [
    [0x0054, 0x0000],
    [0x0120, 0x00cc],
];
const hypnotizedWalking = [
    [0x5249, 0x51f5],
    [0x52f1, 0x529d],
];
const hypnotizedTransition = [
    [0x5273, 0x521f],
    [0x531b, 0x52c7],
];
const walkingTransition = [
    [0x007e, 0x002a],
    [0x014a, 0x00f6],
];
const ascending = [
    [0x0224, 0x0174, 0x0384, 0x02d4],
    [0x024e, 0x019e, 0x03ae, 0x02fe],
    [0x0278, 0x01c8, 0x03d8, 0x0328],
    [0x02a2, 0x01f2, 0x0402, 0x0352],
];
const descending = [
    [0x0a5c, 0x0a10, 0x0b40, 0x0af4],
    [0x0a7e, 0x0a32, 0x0b62, 0x0b16],
    [0x0aa8, 0x0aa8, 0x0b8c, 0x0b8c],
    [0x0aca, 0x0aca, 0x0bae, 0x0bae],
];
const directional = new Map([
    [LemmingPose.JUMP_FINISH, [0x1b62, 0x1d24]],
    [LemmingPose.JUMP_BEGIN, [0x19c2, 0x1b84]],
    [LemmingPose.JUMP_LAND_HIGH, [0x1af6, 0x1cb8]],
    [LemmingPose.JUMP_LAND_EARLY, [0x1b08, 0x1cca]],
    [LemmingPose.JUMP_LAND_MIDDLE, [0x1b1a, 0x1cdc]],
    [LemmingPose.JUMP_LAND_LATE, [0x1b2c, 0x1cee]],
    [LemmingPose.JUMP_LAND_LOW, [0x1b3e, 0x1d00]],
    [LemmingPose.JUMP_LAND_END, [0x1b50, 0x1d12]],
    [LemmingPose.JUMP_RISE, [0x19fc, 0x1bbe]],
    [LemmingPose.JUMP_RISE_END, [0x1a0e, 0x1bd0]],
    [LemmingPose.JUMP_APEX, [0x1a20, 0x1be2]],
    [LemmingPose.JUMP_DESCENT_BEGIN, [0x1a32, 0x1bf4]],
    [LemmingPose.JUMP_DESCENT_1, [0x1a44, 0x1c06]],
    [LemmingPose.JUMP_DESCENT_2, [0x1a56, 0x1c18]],
    [LemmingPose.JUMP_DESCENT_3, [0x1a68, 0x1c2a]],
    [LemmingPose.JUMP_DESCENT_4, [0x1a7a, 0x1c3c]],
    [LemmingPose.JUMP_DESCENT_END, [0x1a8c, 0x1c4e]],
    [LemmingPose.JUMP_BUMP_BEGIN, [0x1ab0, 0x1c72]],
    [LemmingPose.JUMP_BUMP_RISE, [0x1aca, 0x1c8c]],
    [LemmingPose.JUMP_BUMP_APEX, [0x1ae4, 0x1ca6]],
    [LemmingPose.JUMP_DROP, [0x1a9e, 0x1c60]],

    [LemmingPose.PREPARE_TOOL, [0x0d62, 0x0c46]],
    [LemmingPose.RESUME_TOOL, [0x0d8c, 0x0dae]],
    [LemmingPose.RESUME_DIG, [0x0d8c, 0x0dae]],
    [LemmingPose.TOOL_TURN, [0x27ab, 0x27c5]],
    [LemmingPose.PLACE_BRICK, [0x10be, 0x126a]],
    [LemmingPose.AFTER_BRICK, [0x107c, 0x1228]],
    [LemmingPose.BUILD_STEP_UP, [0x1032, 0x11de]],
    [LemmingPose.BUILD_STEP_LEVEL, [0x1100, 0x12f6]],
    [LemmingPose.BUILD_STEP_DOWN, [0x114a, 0x1340]],
    [LemmingPose.BUILD_FINISH, [0x1194, 0x12ac]],
    [LemmingPose.BUILD_CANCEL, [0x1e7c, 0x1e7c]],
    [LemmingPose.BUILD_VERTICAL, [0x1de8, 0x1de8]],
    [LemmingPose.BUILD_VERTICAL_RECOVERY, [0x1e32, 0x1e32]],
    [LemmingPose.THROW_GRENADE, [0x420d, 0x427f]],
    [LemmingPose.HADOKEN, [0x27df, 0x2841]],
    [LemmingPose.HADOKEN_SETTLED, [0x28a3, 0x2905]],
    [LemmingPose.SHIMMY_DROP, [0x44c5, 0x46ab]],
    [LemmingPose.CLIMB_BEGIN, [0x3259, 0x32db]],
    [LemmingPose.CLIMB_DROP, [0x0934, 0x0944]],
    [LemmingPose.DROP_HERE, [0x1592, 0x160c]],
    [LemmingPose.DROP_AHEAD, [0x1686, 0x1710]],
    [LemmingPose.DROP_AHEAD_RECOVERY, [0x179a, 0x1824]],
    [LemmingPose.DROP_FINISH, [0x18ae, 0x1938]],
    [LemmingPose.TAKE_AHEAD, [0x138a, 0x1414]],
    [LemmingPose.TAKE_HERE, [0x149e, 0x1518]],
    [LemmingPose.RELEASE_BLOCK, [0x053c, 0x0576]],
    [LemmingPose.RELEASE_BLOCK_FALL, [0x0888, 0x08a2]],
    [LemmingPose.TURN, [0x0434, 0x047e]],
    [LemmingPose.BEGIN_FALL, [0x08bc, 0x08e6]],
    [LemmingPose.FALL, [0x0910, 0x0922]],
    [LemmingPose.SHORT_FALL, [0x0954, 0x0966]],
    [LemmingPose.LAST_FALL, [0x0978, 0x098a]],
    [LemmingPose.LAND, [0x099c, 0x09d6]],
    [LemmingPose.SPLAT, [0x0f1e, 0x0fa8]],
    [LemmingPose.STEP_DOWN_RECOVERY, [0x00a8, 0x00ba]],
    [LemmingPose.UMBRELLA_OPEN, [0x36ed, 0x373f]],
    [LemmingPose.UMBRELLA_REST_OPEN, [0x3871, 0x38c3]],
    [LemmingPose.RESUME_WALK, [0x0d8c, 0x0dae]],
    [LemmingPose.REST_FALL, [0x0de2, 0x0de2]],
    [LemmingPose.REST_LAST_FALL, [0x0df4, 0x0df4]],
    [LemmingPose.REST_LAND, [0x0e06, 0x0e06]],
    [LemmingPose.REST_SPLAT, [0x0e40, 0x0e40]],
    [LemmingPose.LAND_RECOVERY, [0x0eca, 0x0ef4]],
    [LemmingPose.REST, [0x0d62, 0x0c46]],
    [LemmingPose.REST_TRANSITION, [0x0d62, 0x0c46]],
]);
const toolPreview = new Map([
    [ToolDirection.UP, 0x1dc4],
    [ToolDirection.UP_RIGHT, 0x1dd6],
    [ToolDirection.RIGHT, 0x1d58],
    [ToolDirection.DOWN_RIGHT, 0x1d6a],
    [ToolDirection.DOWN, 0x1d7c],
    [ToolDirection.DOWN_LEFT, 0x1d8e],
    [ToolDirection.LEFT, 0x1da0],
    [ToolDirection.UP_LEFT, 0x1db2],
]);

export function toolPreviewMotionOffset(direction) {
    return toolPreview.get(direction) ?? 0x1d46;
}
const floating = [
    [0x37a3, 0x3791],
    [0x37c7, 0x37b5],
];
const floatingRest = [
    [0x3927, 0x3915],
    [0x394b, 0x3939],
];
const closing = [
    [0x37fb, 0x37d9],
    [0x3847, 0x3825],
];
const closingRest = [
    [0x3987, 0x395d],
    [0x39db, 0x39b1],
];

/** Ground/fall resource selection. Behavior changes belong to the controller. */
export function groundMotionOffset(pose, direction, phase, depth, hypnotized = false) {
    const side = direction > 0 ? 0 : 1;
    if (pose === LemmingPose.RELEASE_BLOCK_TURN)
        return [
            [0x0844, 0x0800],
            [0x0866, 0x0822],
        ][side][Number(phase)];
    if (pose === LemmingPose.WALK)
        return (hypnotized ? hypnotizedWalking : walking)[side][Number(phase)];
    if (pose === LemmingPose.WALK_TRANSITION)
        return (hypnotized ? hypnotizedTransition : walkingTransition)[side][Number(phase)];
    if (pose === LemmingPose.UMBRELLA_FLOAT) return floating[side][Number(phase)];
    if (pose === LemmingPose.UMBRELLA_REST_FLOAT) return floatingRest[side][Number(phase)];
    if (pose === LemmingPose.UMBRELLA_CLOSE) return closing[side][0];
    if (pose === LemmingPose.UMBRELLA_REST_CLOSE) return closingRest[side][0];
    if (pose === LemmingPose.SHIMMY_BEGIN) {
        if (depth < 1 || depth > 4) throw new RangeError("Invalid shimmy grip height");
        return [
            [0x42f1, 0x433b, 0x4385, 0x43d7],
            [0x44d7, 0x4521, 0x456b, 0x45bd],
        ][side][depth - 1];
    }
    if (pose === LemmingPose.SHIMMY_STEP)
        return [
            [0x447b, 0x4431],
            [0x4661, 0x4617],
        ][side][Number(phase)];
    if (pose === LemmingPose.CLIMB_STEP)
        return [
            [0x33b7, 0x335d],
            [0x346b, 0x3411],
        ][side][Number(phase)];
    if (pose === LemmingPose.CLIMB_FINISH)
        return depth === 1 ? [0x34c5, 0x354f][side] : [0x35d9, 0x3663][side];
    if (pose === LemmingPose.REST_STEP) {
        if (depth < 1 || depth > 4) throw new RangeError("Invalid resting step height");
        return [0x0c70, 0x0ca2, 0x0cd4, 0x0d06][depth - 1];
    }
    if (pose === LemmingPose.STEP_UP || pose === LemmingPose.STEP_UP_TRANSITION) {
        if (depth < 1 || depth > 4) throw new RangeError("Invalid ascending step height");
        return ascending[depth - 1][side * 2 + Number(phase)];
    }
    if (pose === LemmingPose.STEP_DOWN) {
        if (depth < 1 || depth > 4) throw new RangeError("Invalid descending step height");
        return descending[depth - 1][side * 2 + Number(phase)];
    }
    const offsets = directional.get(pose);
    if (!offsets) throw new Error(`Chronicles ground motion is not implemented: ${pose}`);
    return offsets[side];
}

export function blockerMotionOffset(pose, direction, phase) {
    const side = direction > 0 ? 0 : 1;
    if (pose === LemmingPose.BEGIN_BLOCK) return [0x04c8, 0x0502][side];
    if (pose === LemmingPose.BLOCK)
        return [
            [0x05fa, 0x05b0],
            [0x068e, 0x0644],
        ][side][Number(phase)];
    if (pose === LemmingPose.BLOCK_TURN)
        return [
            [0x076c, 0x06d8],
            [0x07b6, 0x0722],
        ][side][Number(phase)];
    throw new Error(`Unknown Chronicles blocker motion: ${pose}`);
}

export function umbrellaClosingOffset(pose, direction) {
    const clips = pose === LemmingPose.UMBRELLA_CLOSE ? closing : closingRest;
    return clips[direction > 0 ? 0 : 1][1];
}

export function restingCompletionOffset(pose, direction) {
    const clips = pose === LemmingPose.REST ? [0x0c1c, 0x0d38] : [0x0bd8, 0x0bfa];
    return clips[direction > 0 ? 0 : 1];
}

/** Water animation records selected by overlay 2:7016..71fe. */
export function waterMotionOffset(pose, direction, phase, category, onSurface) {
    const side = direction > 0 ? 0 : 1;
    switch (pose) {
        case LemmingPose.SWIM:
            return [
                [0x3a4f, 0x3a05],
                [0x3ae3, 0x3a99],
            ][side][Number(phase)];
        case LemmingPose.CLIMB_OUT:
            return [0x3b47, 0x3c0d][side];
        case LemmingPose.LEAVE_WATER:
            return [0x3bc1, 0x3c87][side];
        case LemmingPose.SWIM_TURN:
            return [0x3cb9, 0x3d03][side];
        case LemmingPose.WATER_ENTRY:
            if (category === MotionCategory.FALLING) return [0x3d4d, 0x3d8f][side];
            if (category === MotionCategory.RESTING) return 0x3dd1;
            if (category === MotionCategory.JUMPING) return [0x3e13, 0x3e55][side];
            throw new Error(`Unsupported water entry category: ${category}`);
        case LemmingPose.WATER_RECOVERY:
            if (category !== MotionCategory.FALLING) return 0x3f3f;
            return (onSurface ? [0x3e97, 0x3eeb] : [0x3ec1, 0x3f15])[side];
        case LemmingPose.DROWN:
            if (!onSurface) return 0x4117;
            if (category === MotionCategory.RESTING) return 0x4085;
            return (
                category === MotionCategory.SWIM_TURN_RECOVERY ? [0x41a9, 0x41db] : [0x3f61, 0x3ff3]
            )[side];
        default:
            throw new Error(`Chronicles water motion is not implemented: ${pose}`);
    }
}

export function shoreCompletionOffset(direction) {
    return direction > 0 ? 0x3b2d : 0x3bf3;
}
