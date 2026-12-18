import { ReplayCommand } from "../replay/commands.mjs";
import { ChroniclesKey, chroniclesScanCode, chroniclesKeyCode } from "./keys.mjs";
import { CollisionField } from "../collision.mjs";
import { LemmingPose, LemmingState } from "../lemming-states.mjs";
import { ToolKind } from "../tools.mjs";
import { ToolbarAction } from "./action-types.mjs";
import { queueToolbarAction } from "./actions.mjs";
import { actorAtPointer, pointerHitsActor, toolbarAtPointer } from "./hit-testing.mjs";
import {
    directionAtPointer,
    updateDirectionPermission,
    initialToolDirection,
} from "./direction.mjs";
import { ChroniclesToolDisplay } from "./tool-display.mjs";
import { ChroniclesCursorKind } from "../graphics/cursor.mjs";

const TOOL_DRAG_THRESHOLD = 5; // Logical pixels on the 320x200 canvas.

/** Logical input requests; browser listeners only supply pointer/button events. */
export class ChroniclesGameplayInput {
    constructor(world, viewport, toolbar, { history = { preserveFacing: false } } = {}) {
        Object.assign(this, { world, viewport, toolbar, history });
        this.pointer = null;
        this.primaryHeld = false;
        this.toolDrag = null;
        this.selectedActor = this.hoveredActor = null;
        this.hoveredTools = null;
        this.fastForward = false;
        this.rightHeld = false;
        this.nukeArmRemaining = 0;
        this.display = new ChroniclesToolDisplay();
        this.events = [];
        this.requests = [];
        this.directionActor = null;
        this.directionPermitted = false;
        this.directionVisible = true;
        this.directionBlink = false;
    }

    move(point) {
        this.pointer = point ? { x: Math.floor(point.x), y: Math.floor(point.y) } : null;
    }

    canPan() {
        this.updateHover();
        return !this.world.toolSelection.open && !this.hoveredActor && !this.hoveredTools;
    }

    tapField(point) {
        // Preserve empty clicks for pause and replay takeover without retargeting a moving actor.
        const command = {
            type: ReplayCommand.WORLD_CLICK,
            x: Math.floor(point.x) + this.viewport.x,
            y: Math.floor(point.y) + this.viewport.y,
        };
        this.events.push({ type: "press", button: 0, command });
    }

    press(button) {
        if (button === 0) this.primaryHeld = true;
        if (button === 2) this.rightHeld = true;
        let command = null;
        if (button === 0) {
            this.updateHover();
            command = this.clickCommand();
            const actor = this.hoveredActor;
            const kind = actor?.carriedTool?.kind;
            this.toolDrag =
                command?.action === ToolbarAction.USE &&
                (kind === ToolKind.BRICK || kind === ToolKind.SPADE)
                    ? { actor, start: this.pointer, direction: null }
                    : null;
        }
        this.events.push({ type: "press", button, command });
    }

    release(button, { cancelled = false } = {}) {
        if (button === 0) {
            this.primaryHeld = false;
            if (this.toolDrag) {
                const direction = cancelled ? null : this.dragDirection();
                if (direction) this.toolDrag.direction = direction;
                else this.toolDrag = null;
            }
        }
        if (button === 2) this.rightHeld = false;
        this.events.push({ type: "release", button });
    }

    dragDirection() {
        const { actor, start } = this.toolDrag;
        const point = this.pointer;
        if (!point || point.y >= this.viewport.height) return null;
        if (Math.hypot(point.x - start.x, point.y - start.y) < TOOL_DRAG_THRESHOLD) return null;
        if (pointerHitsActor(actor, this.worldPointer)) return null;
        return directionAtPointer(actor, point, this.viewport);
    }

    key(event) {
        if (chroniclesScanCode(event.code) === null) return;
        event.preventDefault();
        this.events.push({ type: "key", code: event.code });
    }

    applyKey(code) {
        const { world } = this;
        const wasPaused = world.paused;
        world.paused = false;
        const action = /^F([1-5])$/.exec(code);
        if (action) this.selectAction(Number(action[1]));
        else if (code === "KeyZ" || code === "KeyX") {
            const current = this.toolbar.animation.selected;
            this.selectAction(((current - 1 + (code === "KeyZ" ? 4 : 1)) % 5) + 1);
        } else if (code === "Enter" || code === "NumpadEnter") {
            world.playEffect(2);
            this.fastForward = !this.fastForward;
        } else if (code === "KeyP" || code === "Backquote") {
            world.playEffect(2);
            world.paused = !wasPaused;
        } else {
            const requests = {
                Escape: "exit",
                KeyR: "restart",
                KeyM: "toggle-music",
                KeyS: "toggle-effects",
            };
            if (requests[code]) this.requests.push({ type: requests[code] });
        }
    }

    resetHeld() {
        if (this.rightHeld) this.fastForward = false;
        this.primaryHeld = this.rightHeld = false;
        this.toolDrag = null;
        this.events.length = 0;
    }

    get worldPointer() {
        if (!this.pointer) return null;
        return { x: this.pointer.x + this.viewport.x, y: this.pointer.y + this.viewport.y };
    }

    updateHover() {
        const { world, pointer } = this;
        if (this.selectedActor && !world.lemmings.includes(this.selectedActor))
            this.selectedActor = null;
        this.hoveredActor = null;
        this.hoveredTools = null;
        if (!pointer || pointer.y >= this.viewport.height || world.toolSelection.open) return;
        const point = this.worldPointer;
        this.hoveredActor = actorAtPointer(world.lemmings, point, this.selectedActor);
        if (this.hoveredActor || !(world.collisions.at(point.x, point.y) & CollisionField.PICKUP))
            return;
        const column = Math.floor(point.x / 8);
        const row = Math.floor(point.y / 2);
        for (const tools of world.inventory.groups) {
            const head = world.inventory.entries.get(tools[0]);
            const top = head.y / 2;
            if (head.x / 8 === column && top >= row - 3 && top <= row) {
                this.hoveredTools = tools;
                break;
            }
        }
    }

    selectAction(action) {
        if (action !== ToolbarAction.USE && this.world.toolSelection.open) {
            this.cancelDirection();
        }
        if (action === this.toolbar.animation.selected) return;
        this.world.playEffect(2);
        this.toolbar.select(action);
    }

    cycleActor() {
        if (!this.worldPointer) return;
        this.selectedActor = actorAtPointer(
            this.world.lemmings,
            this.worldPointer,
            this.selectedActor,
            { cycle: true },
        );
        this.updateHover();
    }

    clickCommand() {
        const { pointer, world } = this;
        if (!pointer || world.finished) return null;
        if (pointer.y >= this.viewport.height) return { type: ReplayCommand.TOOLBAR, ...pointer };
        if (world.toolSelection.open) {
            // A second tap can land before a pointer move has updated the preview.
            const direction = directionAtPointer(world.toolSelection.actor, pointer, this.viewport);
            return this.directionCommand(direction);
        }
        if (this.hoveredActor)
            return {
                type: ReplayCommand.ACTOR_ACTION,
                actorId: this.hoveredActor.id,
                action: this.toolbar.animation.selected,
            };
        return { type: ReplayCommand.WORLD_CLICK, ...this.worldPointer };
    }

    directionCommand(direction) {
        const { toolSelection, collisions } = this.world;
        return {
            type: ReplayCommand.DIRECTION,
            direction,
            preserveFacing: updateDirectionPermission(toolSelection.actor, collisions, direction),
        };
    }

    /** The same semantic action is used by live input and recorded demonstrations. */
    applyCommand(command, { replaying = false } = {}) {
        const { world } = this;
        const wasPaused = world.paused;
        if (command.type === ReplayCommand.KEY) {
            this.applyKey(chroniclesKeyCode(command.scanCode));
            // These original controls remain usable while playing without taking over the replay.
            return ![
                ChroniclesKey.ESCAPE,
                ChroniclesKey.FAST_FORWARD,
                ChroniclesKey.PAUSE,
                ChroniclesKey.BACKQUOTE,
                ChroniclesKey.EFFECTS,
                ChroniclesKey.MUSIC,
                ChroniclesKey.SINGLE_STEP,
                ChroniclesKey.SHIFT,
            ].includes(command.scanCode);
        }
        world.paused = false;
        if (command.type === ReplayCommand.TOOLBAR) {
            const button = toolbarAtPointer(command);
            if (button?.type === "action") this.selectAction(button.action);
            else if (button?.type === "pause") {
                world.playEffect(2);
                world.paused = !wasPaused;
                return false;
            } else if (button?.type === "fast-forward") {
                world.playEffect(2);
                this.fastForward = !this.fastForward;
                return false;
            } else if (button?.type === "nuke") {
                if (this.nukeArmRemaining) {
                    this.nukeArmRemaining = 0;
                    world.startNuke();
                } else this.nukeArmRemaining = this.fastForward ? 30 : 10;
            }
        } else if (command.type === ReplayCommand.ACTOR_ACTION) {
            const actor = world.lemmings.find(({ id }) => id === command.actorId);
            if (actor)
                queueToolbarAction(actor, command.action, world.toolSelection, (id) =>
                    world.playEffect(id),
                );
            else world.playEffect(4);
        } else if (command.type === ReplayCommand.DIRECTION) {
            this.history.preserveFacing = command.preserveFacing;
            world.toolSelection.point(command.direction);
            world.toolSelection.confirm({ preserveFacing: command.preserveFacing });
        } else if (command.type === ReplayCommand.CYCLE_NEAR_POINTER) {
            if (world.toolSelection.open) this.cancelDirection();
            else {
                this.selectedActor = actorAtPointer(world.lemmings, command, this.selectedActor, {
                    cycle: true,
                });
            }
        } else if (command.type === ReplayCommand.CYCLE_TOOLS) {
            if (world.toolSelection.open) this.cancelDirection();
            else {
                const ordered = world.lemmings.filter((actor) => !actor.removed).reverse(),
                    current = ordered.indexOf(this.selectedActor),
                    after = [...ordered.slice(current + 1), ...ordered.slice(0, current + 1)];
                this.selectedActor = after.find((actor) => actor.carriedTool) ?? this.selectedActor;
            }
        } else if (command.type === ReplayCommand.POPULATION) {
            world.population.setUnreleased(command.count, { nuking: world.nukeCountdown === 1 });
            this.entryPopulation = command.count;
        } else if (command.type === ReplayCommand.TUTORIAL_TEXT) {
            this.tutorial?.next();
            if (!replaying) world.playEffect(7);
        } else if (command.type === ReplayCommand.SPAWN_LEMMING) {
            world.spawnLemming(command.x & ~7, command.y & ~1, 1, true);
        } else if (command.type === ReplayCommand.REMOVE_SELECTED) {
            this.selectedActor = actorAtPointer(world.lemmings, command, this.selectedActor);
            if (this.selectedActor) world.removeActor(this.selectedActor);
        }
        // WORLD_CLICK is an intentional no-op in gameplay. Original 17a4 only edits terrain
        // when editor mode is active; a recorded click must not assign to a newly arrived actor.
        return true;
    }

    cancelDirection() {
        this.world.toolSelection.point(null);
        this.world.toolSelection.confirm({ preserveFacing: this.history.preserveFacing });
    }

    activate() {
        const command = this.clickCommand();
        if (command) this.applyCommand(command);
    }

    updateToolDisplay() {
        const pressed = this.toolbar.animation.selected === ToolbarAction.USE;
        const options = { pressed, fastForward: this.fastForward };
        let event;
        if (this.hoveredActor) {
            event = this.hoveredActor.carriedTool
                ? this.display.show(this.hoveredActor.carriedTool, options)
                : this.display.clear({ ...options, immediate: true });
        } else if (this.world.toolSelection.open && this.world.toolSelection.actor?.carriedTool) {
            event = this.display.show(this.world.toolSelection.actor.carriedTool, options);
        } else if (this.hoveredTools?.length) {
            const head = this.hoveredTools[0];
            let quantity = 0;
            for (const tool of this.hoveredTools) {
                if (tool.kind !== head.kind) break;
                quantity += tool.quantity;
            }
            event = this.display.show({ kind: head.kind, quantity }, options);
        } else if (this.selectedActor?.carriedTool) {
            event = this.display.show(this.selectedActor.carriedTool, options);
        } else event = this.display.clear(options);
        if (event.restart && pressed) this.toolbar.restartAction();
    }

    /** Called after clock/release and before actor updates, like original 1b99. */
    step({ onCommand = (command) => this.applyCommand(command), playback = null } = {}) {
        if (this.nukeArmRemaining) this.nukeArmRemaining--;
        this.updateHover();
        let admitted = false;
        while (this.events.length) {
            const event = this.events[0];
            const actionable = event.type === "key" || event.type === "press";
            if (admitted && actionable) break;
            this.events.shift();
            let command = null;
            if (event.type === "key")
                command = { type: ReplayCommand.KEY, scanCode: chroniclesScanCode(event.code) };
            else if (event.button === 2) {
                const fast = event.type === "press";
                if (this.fastForward !== fast)
                    command = { type: ReplayCommand.KEY, scanCode: ChroniclesKey.FAST_FORWARD };
            } else if (event.button === 0 && event.type === "press") command = event.command;
            if (command) {
                admitted = true;
                onCommand(command);
            }
        }
        // A quick drag can finish before the lemming reaches its tool selection pose.
        const selection = this.world.toolSelection;
        if (!admitted && this.toolDrag?.direction && selection.open) {
            const { actor, direction } = this.toolDrag;
            this.toolDrag = null;
            if (selection.actor === actor) {
                const command = this.directionCommand(direction);
                if (command.preserveFacing) onCommand(command);
            }
        }
        playback?.();
        this.updateToolDisplay();
        this.toolbar.step({
            paused: this.world.paused,
            fastForward: this.fastForward,
            tool: this.display.tool,
        });
    }

    /** The original world renderer resolves direction input after actor movement. */
    afterStep() {
        const selection = this.world.toolSelection;
        if (!selection.open || selection.actor?.motion.pose !== LemmingPose.TOOL_REST) {
            this.directionActor = null;
            return;
        }
        if (selection.actor !== this.directionActor) {
            this.directionActor = selection.actor;
            if (initialToolDirection(selection.actor, this.world.collisions) === null) {
                selection.point(null);
                selection.confirm();
                selection.actor.command = null;
                selection.actor.state = LemmingState.WALKING;
                this.directionActor = null;
                return;
            }
        }
        if (this.toolDrag?.actor === selection.actor && this.toolDrag.direction)
            selection.point(this.toolDrag.direction);
        else if (this.pointer)
            selection.point(
                directionAtPointer(selection.actor, this.pointer, this.viewport, selection.preview),
            );
        this.directionPermitted = updateDirectionPermission(
            selection.actor,
            this.world.collisions,
            selection.preview,
        );
        if (selection.preview && !this.directionPermitted)
            this.directionBlink = !this.directionBlink;
        this.directionVisible = this.directionPermitted || !this.directionBlink;
    }

    get cursorKind() {
        if (this.world.toolSelection.open) return ChroniclesCursorKind.DIRECTION;
        return this.hoveredActor ? ChroniclesCursorKind.ACTOR : ChroniclesCursorKind.NORMAL;
    }
}
