export const ToolDirection = Object.freeze({
    UP: "up",
    UP_RIGHT: "up-right",
    RIGHT: "right",
    DOWN_RIGHT: "down-right",
    DOWN: "down",
    DOWN_LEFT: "down-left",
    LEFT: "left",
    UP_LEFT: "up-left",
});

export const TOOL_DIRECTIONS = Object.freeze(Object.values(ToolDirection));
const rightward = new Set([ToolDirection.UP_RIGHT, ToolDirection.RIGHT, ToolDirection.DOWN_RIGHT]);
const leftward = new Set([ToolDirection.UP_LEFT, ToolDirection.LEFT, ToolDirection.DOWN_LEFT]);

/** Direction preview and confirmation belong to the level, independently of any input device. */
export class ChroniclesToolSelection {
    constructor() {
        this.actor = null;
        this.pendingActor = null;
        this.open = false;
        this.preview = null;
        this.choice = null;
        this.applied = false;
        this.preserveFacing = true;
    }

    cancel() {
        this.actor = null;
        this.pendingActor = null;
        this.open = false;
        this.preview = this.choice = null;
        this.applied = false;
        this.preserveFacing = true;
    }

    begin(actor) {
        this.actor = actor;
        this.open = true;
        this.choice = null;
        this.applied = false;
    }

    point(direction) {
        if (direction !== null && !TOOL_DIRECTIONS.includes(direction))
            throw new RangeError(`Unknown Chronicles tool direction ${direction}`);
        this.preview = direction;
    }

    confirm({ preserveFacing = true } = {}) {
        this.choice = this.preview;
        this.open = false;
        this.applied = false;
        this.preserveFacing = preserveFacing;
    }

    /** Original confirmation applies facing only when the stationary animation completes. */
    apply(actor) {
        if (!this.preserveFacing) {
            actor.direction = -actor.direction;
            actor.previousPickup = null;
        }
        if (rightward.has(this.choice)) actor.direction = 1;
        if (leftward.has(this.choice)) actor.direction = -1;
        if (!this.preserveFacing) this.choice = null;
        this.applied = true;
        this.actor = null;
        this.pendingActor = null;
    }
}
