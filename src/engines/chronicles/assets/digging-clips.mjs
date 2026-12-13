import { LemmingPose as Pose } from "../lemming-states.mjs";

const clips = new Map([
    [Pose.PREPARE_DIG, [[0x2077], [0x20a1]]],
    [
        Pose.DIG_VERTICAL_RECOVERY,
        [
            [0x225b, 0x21f7],
            [0x2295, 0x2229],
        ],
    ],
    [
        Pose.DIG_DOWN_RECOVERY,
        [
            [0x225b, 0x21f7],
            [0x2295, 0x2229],
        ],
    ],
    [
        Pose.DIG_LEVEL,
        [
            [0x22cf, 0x20cb],
            [0x23cd, 0x2107],
        ],
    ],
    [
        Pose.DIG_DOWN_LEVEL,
        [
            [0x22cf, 0x20cb],
            [0x23cd, 0x2107],
        ],
    ],
    [
        Pose.DIG_LEVEL_RECOVERY,
        [
            [0x225b, 0x22e9],
            [0x2295, 0x23e7],
        ],
    ],
    [
        Pose.DIG_DOWN_LEVEL_RECOVERY,
        [
            [0x225b, 0x22e9],
            [0x2295, 0x23e7],
        ],
    ],
    [Pose.DIG_LEVEL_DROP, [[0x231b], [0x2419]]],
    [
        Pose.DIG_UP,
        [
            [0x232d, 0x20ed, 0x20cb],
            [0x242b, 0x2129, 0x2107],
        ],
    ],
    [
        Pose.DIG_UP_RECOVERY,
        [
            [0x2393, 0x233f],
            [0x2491, 0x243d],
        ],
    ],
    [Pose.DIG_UP_DROP, [[0x2379], [0x2477]]],
    [Pose.DIG_SPLAT, [[0x24cb], [0x2565]]],
]);
const descending = [
    [0x2167, 0x2179, 0x218b, 0x219d],
    [0x21af, 0x21c1, 0x21d3, 0x21e5],
];

/** Original LEMDATA3 selections; these records describe motion, not executable instructions. */
export function diggingMotionOffsets(pose, direction, depth) {
    const side = direction > 0 ? 0 : 1;
    if (pose === Pose.DIG_VERTICAL || pose === Pose.DIG_DOWN) {
        if (depth < 1 || depth > 4) throw new RangeError("Invalid Chronicles digging depth");
        return [descending[side][depth - 1], side ? 0x2155 : 0x2143, side ? 0x2107 : 0x20cb];
    }
    if (pose === Pose.JUMP_FALL) return [descending[side][depth <= 1 ? 0 : 1]];
    const offsets = clips.get(pose)?.[side];
    if (!offsets) throw new Error(`Unknown Chronicles digging motion ${pose}`);
    return offsets;
}
