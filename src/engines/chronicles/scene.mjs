import { readWorldMarker, WorldMarkerKind } from "./markers.mjs";
import { ChroniclesRegionUpdates } from "./region-updates.mjs";
import { CollisionField } from "./collision.mjs";
import { ChroniclesCollisionMap } from "./collision.mjs";
import { ChroniclesObject, ObjectKind } from "./objects.mjs";
import { ChroniclesLandscape, LandscapeLayer } from "./graphics/landscape.mjs";
import { ChroniclesToolStack } from "./tools.mjs";
import { ChroniclesInventory } from "./inventory.mjs";

const layers = new Map([
    [ObjectKind.DESTRUCTIBLE, LandscapeLayer.DESTRUCTIBLE],
    [ObjectKind.OBJECT, LandscapeLayer.OBJECT],
    [ObjectKind.PICKUP, LandscapeLayer.PICKUP],
    [ObjectKind.CREATURE, LandscapeLayer.CREATURE],
    [ObjectKind.TERRAIN, LandscapeLayer.TERRAIN],
]);

/** Overlay 2:3687 loads destructible placements first, then permanent placements, in file order. */
export class ChroniclesScene {
    constructor(level) {
        this.level = level;
        this.collisions = new ChroniclesCollisionMap(level.width, level.height);
        this.landscape = new ChroniclesLandscape(level.width, level.height, this.collisions);
        this.objects = [];
        this.markers = [];
        this.entrances = [];
        this.placedLemmings = [];
        this.creatureSpawns = [];
        this.interactiveObjects = new Map();
        this.pickups = [];
        this.dirtyPickupRegions = [];
        this.inventory = new ChroniclesInventory({
            onChange: ({ x, y }) => {
                this.inventory.refreshCollisionColumn(this.collisions, x, y);
                this.dirtyPickupRegions.push({ x, y });
            },
        });
        this.pickupDefinitions = new Map(
            [...level.style.permanent.definitions.values()]
                .filter((definition) => definition.flags & 0x8000)
                .map((definition) => [definition.flags & 255, definition]),
        );
        this.regionUpdates = new ChroniclesRegionUpdates(this.collisions, {
            unlimited: true,
            backgroundBlock: (column, row, fields) => this.backgroundBlock(column, row, fields),
            paintBlock: (column, row, block, fade) =>
                this.landscape.replaceBlock(column, row, block, fade),
        });
        for (const kind of ["destructible", "permanent"])
            for (const placement of level[kind])
                this.place(placement, level.style[kind], kind === "permanent");
    }

    /** Resident ad2c/f2f8: exposed pickup graphics take priority over an animated object. */
    backgroundBlock(column, row, fields = this.collisions.cell(column, row)) {
        if (fields & CollisionField.PICKUP) {
            for (const tools of this.inventory.groups) {
                const head = this.inventory.entries.get(tools[0]);
                const top = head.y / 2;
                if (head.x / 8 !== column || row < top || row >= top + 4) continue;
                const definition = this.pickupDefinitions.get(tools[0].kind);
                if (!definition) return 0;
                const bank = this.level.style.permanent;
                return bank.block(bank.backgroundBlock(definition.id, 0, 0, row - top));
            }
            return 0;
        }
        const reference = (fields & CollisionField.OBJECT_REFERENCE) >>> 8;
        const object = this.interactiveObjects.get(reference);
        if (!object) return 0;
        const id = object.bank.backgroundBlock(
            object.definition.id,
            object.frame,
            column - object.x / 8,
            row - object.y / 2,
        );
        return object.bank.block(id);
    }

    /** Collection and ground motion report old/new columns, independent of terrain changes. */
    redrawPickups() {
        const dirty = this.dirtyPickupRegions.splice(0);
        for (const { x, y } of dirty) {
            const column = Math.floor(x / 8);
            for (let row = Math.floor(y / 2); row < Math.floor(y / 2) + 4; row++) {
                const fields = this.collisions.cell(column, row);
                if (!(fields & CollisionField.SOLID))
                    this.regionUpdates.redrawBackground(column, row);
            }
        }
    }

    /** Original animation order follows permanent object placement order. */
    advanceObjects(options) {
        const events = [];
        for (const object of this.objects) {
            if (
                object.kind === ObjectKind.CREATURE ||
                object.kind === ObjectKind.PICKUP ||
                object.kind === ObjectKind.DESTRUCTIBLE
            )
                continue;
            const event = object.advance(options);
            if (!event) continue;
            if (event.changed)
                this.landscape.draw(
                    object.bank.frame(object.definition.id, object.frame),
                    object.x,
                    object.y,
                    layers.get(object.kind),
                );
            events.push({ object, ...event });
        }
        return events;
    }

    place(placement, bank, permanent) {
        const definition = bank.definitions.get(placement.id);
        if (!definition) throw new RangeError(`Unknown Chronicles object ${placement.id}`);
        const object = new ChroniclesObject(this.objects.length, placement, definition, permanent);
        object.bank = bank;
        this.objects.push(object);
        for (const cell of bank.collision(placement.id).markers) {
            const marker = readWorldMarker(
                object.x + cell.x * 8,
                object.y + cell.y * 2,
                cell.flags,
            );
            if (!marker) continue;
            marker.source = object;
            this.markers.push(marker);
            if (marker.kind === WorldMarkerKind.ENTRANCE) this.entrances.push(marker);
            else if (marker.kind === WorldMarkerKind.LEMMING) this.placedLemmings.push(marker);
            else this.creatureSpawns.push(marker);
        }
        if (object.kind === ObjectKind.CREATURE) {
            // Creature markers seed actors; their editor placeholder tiles stay hidden.
            return object;
        }
        if (object.kind === ObjectKind.PICKUP) {
            object.tool = new ChroniclesToolStack(definition.flags & 255);
            this.pickups.push(object);
            this.inventory.place(object.tool, object.x, object.y, object);
        }
        const layer = layers.get(object.kind);
        this.landscape.draw(bank.frame(placement.id), object.x, object.y, layer);
        if (object.frame)
            this.landscape.draw(bank.frame(placement.id, object.frame), object.x, object.y, layer);

        let reference = 0;
        if (object.kind === ObjectKind.OBJECT) {
            // Resident a7ef/a814 reserve reference zero for an absent object.
            reference = (this.interactiveObjects.size + 1) << 8;
            this.interactiveObjects.set(reference >>> 8, object);
        }
        // Resident aa2f draws against the existing grid before it installs the new object's fields.
        const collision =
            object.kind === ObjectKind.PICKUP
                ? {
                      width: definition.widthCells,
                      height: definition.heightCells,
                      cells: new Uint16Array(definition.widthCells * definition.heightCells).fill(
                          definition.flags,
                      ),
                  }
                : bank.collision(placement.id);
        this.collisions.stamp(collision, object.x, object.y, { reference });
        return object;
    }
}
