// Original map bit fields. Equal numeric values in different fields have different meanings.

/** L2:172d..18e8. L2OB part flags control placement expansion and collision registration. */
export const ObjectPartFlags = Object.freeze({
    COLLISION_ACTION_MASK: 0x00ff,
    REUSE_PREVIOUS_COLLISION: 0x0400,
    REGISTER_COLLISION: 0x0800,
    REPEAT_Y: 0x1000,
    REPEAT_X: 0x2000,
    RELATIVE_Y: 0x4000,
    RELATIVE_X: 0x8000,
});

/** VGA:0534/0938 and L2:3e4e. Packed animation index, drawing mode and playback flags. */
export const ObjectGraphicFlags = Object.freeze({
    ANIMATION_INDEX_MASK: 0x00ff,
    PRESERVE_BLOCK_INDEX: 0x0100,
    UPDATE_BACKGROUND: 0x0200,
    REDRAW: 0x0400,
    PLAY_ONCE: 0x0800,
    AUTO_ANIMATE: 0x1000,
    SPRITE: 0x2000,
    INTERNAL_BANK: 0x4000,
    BUILTIN_BANK: 0x8000,
});

// With no animation index or other flags, this exact value marks a metadata-only part.
export const METADATA_ONLY_GRAPHIC = ObjectGraphicFlags.BUILTIN_BANK;

/** L2MP flags after byte swapping; the low bits encode a collision point and object index. */
export const CellFlags = Object.freeze({
    POINT_X_HIGH_BIT: 0x0001,
    POINT_Y_MASK: 0x000e,
    POINT_Y_SHIFT: 1,
    POINT_MODE_MASK: 0x0030,
    POINT_MODE_SHIFT: 4,
    COLLISION_INDEX_MASK: 0x0fc0,
    COLLISION_INDEX_SHIFT: 6,
    STEEL: 0x1000,
    ATTRACTOR: 0x2000,
    SCENERY: 0x4000,
});

/** L2MP's block word contains a ten-bit tile index followed by cell attributes. */
export const TERRAIN_BLOCK_INDEX_MASK = 0x03ff;
export const CellAttributes = Object.freeze({
    MASK: 0xfc00,
    COLLISION_KIND_MASK: 0x1800,
    POINT_X_SHIFT: 13,
});

export const CollisionKind = Object.freeze({
    OBJECT: 0x0800,
    ENVIRONMENT: 0x1000, // Exit, water or ice, selected by the collision index.
    TRANSPORT: 0x1800,
});

/** PROCESS:0823. Point matching is independent of the cell's collision kind. */
export const CollisionPointMode = Object.freeze({
    WHOLE_CELL: 0,
    EXACT: 1,
    RADIUS_2: 2,
    RADIUS_4: 3,
});
