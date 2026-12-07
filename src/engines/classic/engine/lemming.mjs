/** A lemming's persistent abilities are independent of its current action. */
export class Lemming {
    constructor(id, x, y) {
        this.id = id;
        this.x = x;
        this.y = y;
        this.direction = 1;
        this.state = "falling";
        this.animationState = null;
        this.frame = 0;
        this.alive = true;
        this.climber = false;
        this.floater = false;
        this.bombTicks = null;
        this.fallDistance = 3;
        this.bricks = 0;
        this.motionStep = 0;
        this.blockerCells = null;
        this.firstDig = false;
        this.explosionAge = 0;
    }
    transition(state, game) {
        if (this.state === "blocking" && state !== "blocking")
            game.interactions.removeBlocker(this);
        this.state = state;
        this.animationState = null;
        this.frame = 0;
        this.motionStep = 0;
        if (state === "falling") this.fallDistance = 3;
        if (state === "building") this.bricks = 12;
        if (state === "digging") this.firstDig = true;
        if (state === "exploding") this.explosionAge = 0;
        if (state === "splatting") {
            this.bombTicks = null;
            game.audio.effect("splat");
        }
        if (state === "ohno") game.audio.effect("ohno");
    }
    remove(game) {
        game.interactions.removeBlocker(this);
        this.alive = false;
    }
}
export const ANIMATION = Object.freeze({
    walking: { name: "walking", directions: 9, offsetY: -10 },
    stepping: { name: "walking", directions: 9, offsetY: -10 },
    falling: { name: "falling", directions: 4, offsetY: -10 },
    floating: { name: "floating", directions: 8, offsetY: -16 },
    jumping: { name: "jumping", directions: 8, offsetY: -12 },
    climbing: { name: "climbing", directions: 8, offsetY: -12 },
    hoisting: { name: "hoisting", directions: 8, offsetY: -12 },
    building: { name: "building", directions: 16, offsetY: -13 },
    bashing: { name: "bashing", directions: 32, offsetY: -10 },
    mining: { name: "mining", directions: 24, offsetY: -13 },
    digging: { name: "jumping", directions: 0, offsetY: -12 },
    blocking: { name: "blocking", directions: 0, offsetY: -10 },
    shrugging: { name: "shrugging", directions: 8, offsetY: -10 },
    ohno: { name: "ohno", directions: 0, offsetY: -10 },
    exploding: { name: "exploding", directions: 0, offsetY: -25, offsetX: -16 },
    splatting: { name: "splatting", directions: 0, offsetY: -10 },
    drowning: { name: "drowning", directions: 0, offsetY: -10 },
    exiting: { name: "exiting", directions: 0, offsetY: -13 },
    frying: { name: "frying", directions: 0, offsetY: -14 },
});
