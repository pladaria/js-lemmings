import { CellFlags, CellAttributes, CollisionKind } from "./map-flags.mjs";
import { TribesFanPump } from "./physics/fan-pump.mjs";
import { adjustTransport } from "./states/transports.mjs";

/** Original panel rectangles in visible canvas coordinates (L2:300f/334f). */
export function tribesPanelCommand(point) {
    if (!point) return null;
    for (let index = 0; index < 12; index++) {
        const left = index < 8 ? index * 32 : index % 2 === 0 ? 256 : 288;
        const top = index < 8 ? 170 : index < 10 ? 160 : 180;
        const height = index < 8 ? 30 : 20;
        if (point.x >= left && point.x <= left + 32 && point.y >= top && point.y <= top + height)
            return index;
    }
    return null;
}

/** L2 input sampling, panel selection and fan winding have separate clocks from physics. */
export class TribesGameInput {
    constructor(simulation) {
        this.simulation = simulation;
        this.command = 0;
        this.previousSkill = 0;
        this.nukeTicks = 0;
        this.verticalScroll = true;
        this.fanHeld = false;
        this.pump = new TribesFanPump(simulation.tables);
    }

    select(command) {
        if (!Number.isInteger(command) || command < 0 || command >= 12) return false;
        if (
            command < 8 &&
            (!this.simulation.world.level.skills[command] ||
                !this.simulation.world.skillCounts[command])
        )
            return false;
        if (command >= 8 && command !== 9) {
            if (this.command === command) command = this.previousSkill;
            else if (this.command < 8) this.previousSkill = this.command;
        }
        this.command = command;
        if (command < 8) this.pump = new TribesFanPump(this.simulation.tables);
        this.simulation.audio.playEffect(5);
        return true;
    }

    cycle(direction) {
        if (this.command > 7) return this.select(0);
        for (let offset = 1; offset <= 8; offset++)
            if (this.select((this.command + offset * direction + 8) & 7)) return true;
        return false;
    }

    get paused() {
        return this.command === 8;
    }

    setFastForward(active) {
        if ((this.command === 11) === active) return false;
        return this.select(11);
    }

    transportAt(x, y) {
        const cell = this.simulation.terrain.cellAt(x, y);
        if (
            !cell ||
            (cell.attributes & CellAttributes.COLLISION_KIND_MASK) !== CollisionKind.TRANSPORT ||
            cell.flags & CellFlags.POINT_MODE_MASK
        )
            return null;
        const index =
            (cell.flags & CellFlags.COLLISION_INDEX_MASK) >> CellFlags.COLLISION_INDEX_SHIFT;
        return this.simulation.world.collisionObjects[index];
    }

    canPan(point) {
        const sim = this.simulation;
        // The fan, bow and rope accept input anywhere on the playfield.
        if (!this.paused && (this.command === 10 || !sim.archerAvailable || !sim.roperAvailable))
            return false;
        const origin = sim.world.viewportOrigin;
        const x = point.x + origin.x,
            y = point.y + origin.y;
        return !sim.lemmingsAt(x, y).length && !this.transportAt(x, y);
    }

    /** Called at every VGA retrace, including while paused. */
    sampleFan() {
        // The retrace callback reads the held mask last sampled by L2:28d6's main-loop call.
        this.pump.update(this.command === 10, this.fanHeld);
        this.simulation.fan.strength = this.pump.strength;
    }

    step(input, { continueAfterEnd = false } = {}) {
        const { simulation } = this;
        const world = simulation.world;
        this.fanHeld = !input.mapDragging && Boolean(input.leftHeld);
        const held = input.held ?? new Set();
        for (const key of input.codes ?? []) {
            if (/^F[1-8]$/.test(key)) this.select(Number(key.slice(1)) - 1);
            else if (key === "Space") this.select(10);
            else if (key === "KeyZ") this.cycle(-1);
            else if (key === "KeyX") this.cycle(1);
            else if (key === "KeyS") this.verticalScroll = !this.verticalScroll;
        }
        const point = input.pointer;
        const horizontal = input.mapDragging
            ? 0
            : held.has("ArrowLeft")
              ? -1
              : held.has("ArrowRight")
                ? 1
                : point?.x <= 0
                  ? -1
                  : point?.x >= 320
                    ? 1
                    : 0;
        const vertical = input.mapDragging
            ? 0
            : held.has("ArrowUp")
              ? -1
              : held.has("ArrowDown")
                ? 1
                : this.verticalScroll && point?.y <= 0
                  ? -1
                  : this.verticalScroll && point?.y >= 200
                    ? 1
                    : 0;
        world.scroll(horizontal, vertical);
        let pressed = input.leftPressed && (!input.mapDragging || Boolean(input.pointerPress));
        // Use the press location even if the pointer moves before the next game tick.
        const actionPoint = pressed ? (input.pointerPress?.point ?? point) : point;
        // Keep the toolbar active while inspecting a paused level. Its top row starts at y=160.
        if (this.paused && actionPoint?.y < 160) pressed = false;
        if (pressed && actionPoint?.y < 168) this.setFastForward(false);
        if (this.command === 10 && (input.codes ?? []).includes("Space")) pressed = false;
        const origin = world.viewportOrigin;
        const x =
            pressed && input.pointerPress
                ? input.pointerPress.world.x
                : (actionPoint?.x ?? -1000) + origin.x;
        const y =
            pressed && input.pointerPress
                ? input.pointerPress.world.y
                : (actionPoint?.y ?? -1000) + origin.y;
        Object.assign(simulation.pointer, { x, y, leftPressed: pressed });
        Object.assign(simulation.fan, { x, y });
        if (actionPoint?.y < 168 && this.command < 8) {
            const candidates = simulation.lemmingsAt(x, y);
            if (pressed) simulation.assignSkillAt(x, y, this.command);
            if (!candidates.length && input.leftHeld && !input.mapDragging) {
                const collision = this.transportAt(x, y);
                if (collision) adjustTransport(collision.object, collision.action);
            }
        }
        simulation.update({
            paused: this.paused,
            fastForward: this.command === 11,
            continueAfterEnd,
            beforePresentation: () => {
                // L2:04bb/2eb9: keyboard requests and panel clicks precede presentation timers.
                if ((input.codes ?? []).includes("Enter")) this.select(11);
                else if ((input.codes ?? []).includes("KeyP")) this.select(8);
                if (this.nukeTicks) this.nukeTicks--;
                const command = pressed ? tribesPanelCommand(actionPoint) : null;
                if (command !== null) {
                    this.select(command);
                    if (this.command === 9 && !simulation.nuking) {
                        if (this.nukeTicks) simulation.nuke();
                        else this.nukeTicks = 30;
                    }
                }
                return { paused: this.paused, fastForward: this.command === 11 };
            },
        });
        if (simulation.ended) return "finish";
        return input.escape ? "restart" : null;
    }
}
