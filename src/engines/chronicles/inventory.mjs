import { ActorSound } from "./audio/cues.mjs";
import { COLLISION_CELL_HEIGHT, COLLISION_CELL_WIDTH, CollisionField } from "./collision.mjs";

const PICKUP_HEIGHT_CELLS = 4;
const WATER = 0x08000000;

// DOS pickup coordinates are unsigned words, snapped to the collision grid.
const cell = (position, size) => Math.floor((position & 65535) / size);

/** Ground stacks and carried tools, independent of the original linked lists and node pools. */
export class ChroniclesInventory {
    constructor({ onChange = null } = {}) {
        this.entries = new Map();
        this.groups = new Set();
        this.movingGroups = [];
        this.onChange = onChange;
    }

    place(tool, x, y, object = null) {
        if (tool.removed || tool.holder) throw new Error("Cannot place an unavailable tool");
        this.removeFromGround(tool);
        const column = cell(x, COLLISION_CELL_WIDTH);
        const row = cell(y, COLLISION_CELL_HEIGHT);
        const entry = this.entries.get(tool) ?? { tool, object };
        entry.x = column * COLLISION_CELL_WIDTH;
        entry.y = row * COLLISION_CELL_HEIGHT;
        this.entries.set(tool, entry);
        let group = this.groupAt(column, row);
        if (!group) this.groups.add((group = []));
        entry.group = group;
        // Resident 98c1 puts the newly placed stack before the group's previous head.
        group.unshift(tool);
        return entry;
    }

    groupAt(column, row) {
        return [...this.groups].find((tools) => {
            const head = this.entries.get(tools[0]);
            return (
                head.x / COLLISION_CELL_WIDTH === column && head.y / COLLISION_CELL_HEIGHT === row
            );
        });
    }

    /** Resident f45f/f8dc stops at the first unreserved stack, even if its kind is unsuitable. */
    find(x, y, { held = null, excluded = null, reserveFor = null } = {}) {
        const group = this.groupAt(cell(x, COLLISION_CELL_WIDTH), cell(y, COLLISION_CELL_HEIGHT));
        const candidate = group?.find((tool) => !tool.removed && tool.reservedBy === null);
        if (!candidate || candidate === excluded || (held && candidate.kind !== held.kind))
            return null;
        if (reserveFor !== null) candidate.reservedBy = reserveFor;
        return candidate;
    }

    removeFromGround(tool) {
        const entry = this.entries.get(tool);
        if (!entry) return;
        if (entry.moving) {
            const group = entry.moving;
            group.tools.splice(group.tools.indexOf(tool), 1);
            if (!group.tools.length) this.movingGroups.splice(this.movingGroups.indexOf(group), 1);
            entry.moving = null;
        }
        if (!entry.group) return;
        const group = entry.group;
        group.splice(group.indexOf(tool), 1);
        if (!group.length) this.groups.delete(group);
        entry.group = null;
    }

    /** Resident f9b9 transfers a stack or merges its uses into the currently held kind. */
    take(actor, tool) {
        const entry = this.entries.get(tool);
        if (
            !entry ||
            !entry.group ||
            tool.removed ||
            (tool.reservedBy !== null && tool.reservedBy !== actor) ||
            (actor.carriedTool && actor.carriedTool.kind !== tool.kind)
        )
            return false;
        this.removeFromGround(tool);
        tool.reservedBy = null;
        if (actor.carriedTool) actor.carriedTool.merge(tool);
        else actor.carriedTool = tool;
        actor.carriedTool.holder = actor;
        this.onChange?.(entry);
        return true;
    }

    /** Resident f940 drops two pixels above the supplied y, except at row zero. */
    drop(actor, x, y) {
        const tool = actor.carriedTool;
        if (!tool) return null;
        actor.carriedTool = null;
        tool.holder = tool.reservedBy = null;
        const row = cell(y, COLLISION_CELL_HEIGHT);
        this.release(tool, x, Math.max(0, row - 1) * COLLISION_CELL_HEIGHT);
        this.onChange?.(this.entries.get(tool));
        return tool;
    }

    /** Released stacks move as groups and cannot be reserved until landing. */
    release(tool, x, y) {
        if (tool.removed || tool.holder) throw new Error("Cannot release an unavailable tool");
        this.removeFromGround(tool);
        const entry = this.entries.get(tool) ?? { tool, object: null };
        entry.x = cell(x, COLLISION_CELL_WIDTH) * COLLISION_CELL_WIDTH;
        entry.y = cell(y, COLLISION_CELL_HEIGHT) * COLLISION_CELL_HEIGHT;
        entry.group = null;
        entry.moving = { x: entry.x, y: entry.y, tools: [tool] };
        this.entries.set(tool, entry);
        this.movingGroups.push(entry.moving);
        return entry;
    }

    /** Resident f8be updates moving groups before checking stationary support. */
    stepGround(
        collisions,
        {
            gravity = true,
            paused = false,
            suspended = false,
            supportChanged = false,
            playEffect = null,
        } = {},
    ) {
        for (const group of [...this.movingGroups]) {
            const old = { x: group.x, y: group.y };
            const supported = Boolean(collisions.at(group.x, group.y + 8) & CollisionField.SOLID);
            if (!supported && gravity) {
                if (!paused && !suspended) group.y = (group.y + COLLISION_CELL_HEIGHT) & 65535;
                this.entries.get(group.tools[0]).y = group.y;
                if (group.y === collisions.height * COLLISION_CELL_HEIGHT)
                    this.removeMovingGroup(group);
            } else {
                const submerged = Array.from({ length: PICKUP_HEIGHT_CELLS }, (_, row) =>
                    collisions.at(group.x, group.y + row * COLLISION_CELL_HEIGHT),
                ).every((fields) => fields & WATER);
                if (submerged) {
                    this.removeMovingGroup(group);
                    playEffect?.(ActorSound.WATER_ENTRY);
                } else this.settleMovingGroup(group, collisions);
            }
            this.onChange?.(old);
            this.onChange?.({ x: group.x, y: group.y });
        }
        if (supportChanged && gravity) {
            for (const tools of [...this.groups]) {
                const entry = this.entries.get(tools[0]);
                if (
                    tools[0].reservedBy !== null ||
                    collisions.at(entry.x, entry.y + 8) & CollisionField.SOLID
                )
                    continue;
                const group = { x: entry.x, y: entry.y, tools: [...tools] };
                this.groups.delete(tools);
                this.movingGroups.push(group);
                for (const tool of tools) {
                    const moving = this.entries.get(tool);
                    moving.group = null;
                    moving.moving = group;
                }
                this.refreshCollisionColumn(collisions, group.x, group.y);
                this.onChange?.({ x: group.x, y: group.y });
            }
        }
    }

    settleMovingGroup(group, collisions) {
        this.movingGroups.splice(this.movingGroups.indexOf(group), 1);
        // Original falling groups move their head only; covered stacks retain their coordinates.
        const landed = this.groupAt(
            group.x / COLLISION_CELL_WIDTH,
            group.y / COLLISION_CELL_HEIGHT,
        );
        const tools = landed ?? [];
        if (!landed) this.groups.add(tools);
        tools.unshift(...group.tools);
        for (const tool of group.tools) {
            const entry = this.entries.get(tool);
            entry.moving = null;
            entry.group = tools;
        }
        this.refreshCollisionColumn(collisions, group.x, group.y);
    }

    removeMovingGroup(group) {
        this.movingGroups.splice(this.movingGroups.indexOf(group), 1);
        for (const tool of group.tools) {
            tool.removed = true;
            this.entries.get(tool).moving = null;
        }
    }

    /** Resident f51f/f6d4 preserves pickup bits while any overlapping ground stack covers a row. */
    refreshCollisionColumn(collisions, x, y) {
        const column = cell(x, COLLISION_CELL_WIDTH);
        const firstRow = cell(y, COLLISION_CELL_HEIGHT);
        if (column >= collisions.width) return;
        for (let row = firstRow; row < firstRow + PICKUP_HEIGHT_CELLS; row++) {
            if (row >= collisions.height) continue;
            const occupied = [...this.groups].some((tools) => {
                const head = this.entries.get(tools[0]);
                const headRow = head.y / COLLISION_CELL_HEIGHT;
                return (
                    head.x / COLLISION_CELL_WIDTH === column &&
                    row >= headRow &&
                    row < headRow + PICKUP_HEIGHT_CELLS
                );
            });
            const index = row * collisions.width + column;
            collisions.cells[index] =
                (collisions.cells[index] & ~CollisionField.PICKUP) |
                (occupied ? CollisionField.PICKUP : 0);
        }
    }
}
