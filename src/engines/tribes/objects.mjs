import { ObjectPartFlags, ObjectGraphicFlags, CellFlags, CellAttributes } from "./map-flags.mjs";

const swapWord = (value) => ((value & 255) << 8) | (value >> 8);

/** Expand original placements into semantic objects/parts using L2:172d..18e8. */
export function createTribesObjects(level, style, terrain) {
    const objects = [];
    const collisionObjects = [];
    for (const placement of level.objects) {
        const definition = style.objects[placement.type];
        if (!definition) throw new RangeError(`Unknown Tribes object ${placement.type}`);
        const object = {
            type: definition.type,
            x: placement.x,
            y: placement.y,
            parameters: definition.parameters.slice(),
            parts: [],
        };
        let workX = 0;
        let workY = 0;
        for (const part of definition.parts) {
            let distributedFrame = 0;
            const emit = (x, y) => {
                workX = x;
                workY = y;
                let collisionId = null;
                if (part.flags & ObjectPartFlags.REUSE_PREVIOUS_COLLISION) {
                    collisionId = collisionObjects.length - 1;
                } else if (part.flags & ObjectPartFlags.REGISTER_COLLISION) {
                    collisionId = collisionObjects.length;
                    collisionObjects.push({
                        object,
                        action: part.flags & ObjectPartFlags.COLLISION_ACTION_MASK,
                    });
                }
                const output = {
                    x: placement.x + x,
                    y: placement.y + y,
                    graphic: part.graphic,
                    frame: distributedFrame,
                    flags:
                        swapWord(part.collision) |
                        (collisionId === null ? 0 : collisionId << CellFlags.COLLISION_INDEX_SHIFT),
                    attributes: swapWord(part.attributes),
                    collisionId,
                };
                object.parts.push(output);
                if (output.graphic & ObjectGraphicFlags.SPRITE) return;
                if (output.graphic & ObjectGraphicFlags.BUILTIN_BANK) {
                    writeCellMetadata(terrain, output);
                    return;
                }
                const animation =
                    style.animations[output.graphic & ObjectGraphicFlags.ANIMATION_INDEX_MASK];
                if (!animation) throw new RangeError(`Unknown object graphic ${output.graphic}`);
                if (definition.type === 6)
                    distributedFrame = (distributedFrame + 1) % animation.frames.length;
                const frame = animation.frames[distributedFrame];
                for (let row = 0; row < animation.height; row++)
                    for (let column = 0; column < animation.width; column++) {
                        const block = frame[row * animation.width + column];
                        const x = output.x + column * 16;
                        const y = output.y + row * 8;
                        const index = cellIndex(terrain, x, y);
                        if (index < 0) continue;
                        terrain.cells[index] = {
                            flags: output.flags,
                            block,
                            attributes: output.attributes & CellAttributes.MASK,
                        };
                        terrain.writeBlock(
                            x,
                            y,
                            style.blocks[block],
                            !(output.flags & CellFlags.SCENERY),
                        );
                    }
            };
            const emitRow = (y) => {
                if (!(part.flags & ObjectPartFlags.REPEAT_X)) {
                    emit(part.x + (part.flags & ObjectPartFlags.RELATIVE_X ? workX : 0), y);
                    return;
                }
                let x = workX;
                for (let repeat = 0; repeat <= placement.repeatX; repeat++) {
                    if (part.flags & ObjectPartFlags.RELATIVE_X) x += part.x;
                    emit(x, y);
                }
            };
            if (!(part.flags & ObjectPartFlags.REPEAT_Y)) {
                emitRow(part.y + (part.flags & ObjectPartFlags.RELATIVE_Y ? workY : 0));
            } else {
                let y = workY;
                for (let repeat = 0; repeat <= placement.repeatY; repeat++) {
                    const previousX = workX;
                    emitRow(y);
                    workX = previousX;
                    if (part.flags & ObjectPartFlags.RELATIVE_Y) y += part.y;
                }
                workY = y;
            }
        }
        objects.push(object);
    }
    terrain.captureBackground();
    return { objects, collisionObjects };
}

function cellIndex(terrain, x, y) {
    if (terrain.index(x, y) < 0) return -1;
    return Math.floor(y / 8) * terrain.columns + Math.floor(x / 16);
}

function writeCellMetadata(terrain, part) {
    const index = cellIndex(terrain, part.x, part.y);
    if (index < 0) return;
    const cell = terrain.cells[index];
    cell.flags = part.flags;
    cell.attributes = part.attributes & CellAttributes.MASK;
    terrain.refreshCollision(part.x, part.y);
}
