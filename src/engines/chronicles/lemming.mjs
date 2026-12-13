import { consumeActionRequest } from "./input/actions.mjs";
import { advanceObjectReaction } from "./actions/object-reactions.mjs";
import {
    creatureReactionOffset,
    creatureReactionEvents,
    creatureReactionFrameEvents,
    queueHypnosisEffect,
} from "./actions/creature-reactions.mjs";
import { ChroniclesMotion } from "./animation.mjs";
import { ActorSound } from "./audio/cues.mjs";
import {
    blockerMotionOffset,
    groundMotionOffset,
    restingCompletionOffset,
    shoreCompletionOffset,
    umbrellaClosingOffset,
    waterMotionOffset,
    toolPreviewMotionOffset,
} from "./assets/motion-clips.mjs";
import { chooseFallingMotion, FATAL_FALL_COUNTER } from "./physics/falling.mjs";
import { chooseWalkingMotion } from "./physics/walking.mjs";
import { chooseFloatingMotion } from "./physics/floating.mjs";
import { chooseShimmyMotion } from "./physics/shimmy.mjs";
import { chooseClimbingMotion } from "./physics/climbing.mjs";
import { restingStep } from "./physics/resting.mjs";
import { chooseWaterMotion } from "./physics/water.mjs";
import { queueNearbyPickup } from "./physics/pickups.mjs";
import { actorBoundaries } from "./physics/boundaries.mjs";
import { canStartBlocking, chooseBlockingMotion } from "./physics/blocking.mjs";
import { ConstructionSlope } from "./physics/building.mjs";
import { advanceConstruction, constructionFrameEvents } from "./actions/construction.mjs";
import { processTurnCommand, turnMotionRequest } from "./actions/turning.mjs";
import { advanceJump } from "./actions/jumping.mjs";
import { attackingFrameEvents } from "./actions/attacking.mjs";
import { processDropCommand, droppingFrameEvents } from "./actions/dropping.mjs";
import { processToolCommands } from "./actions/tool-commands.mjs";
import { advanceDigging, diggingFrameEvents, startDigMotion } from "./actions/digging.mjs";
import { DiggingSlope } from "./physics/digging.mjs";
import { COLLISION_CELL_HEIGHT, COLLISION_CELL_WIDTH, CollisionProbe } from "./collision.mjs";
import { ToolKind } from "./tools.mjs";
import {
    FallingMotion,
    LemmingCommand as Command,
    LemmingPose as Pose,
    LemmingState as State,
    MotionCategory,
    WalkingMotion,
} from "./lemming-states.mjs";

const UMBRELLA_FALL_COUNTER = 6;
const fallingPoses = new Set([
    Pose.STEP_DOWN,
    Pose.FALL,
    Pose.LAST_FALL,
    Pose.REST_FALL,
    Pose.REST_LAST_FALL,
]);
const fallingRequests = new Set(fallingPoses);
// Digging uses its own descending pose, with a different fatal landing animation.
fallingPoses.add(Pose.JUMP_FALL);
const requestedPose = new Map([
    [WalkingMotion.CONTINUE, Pose.NONE],
    [WalkingMotion.WALK, WalkingMotion.WALK],
    [WalkingMotion.STEP_UP, Pose.STEP_UP],
    [WalkingMotion.STEP_DOWN, Pose.STEP_DOWN],
    [WalkingMotion.TURN, Pose.TURN],
    [WalkingMotion.BEGIN_FALL, Pose.BEGIN_FALL],
    [WalkingMotion.RELEASE_BLOCK, Pose.RELEASE_BLOCK],
    [FallingMotion.DROP, Pose.FALL],
    [FallingMotion.LAST_DROP, Pose.LAST_FALL],
    [FallingMotion.LAND, Pose.LAND],
    [FallingMotion.OPEN_UMBRELLA, Pose.OPEN_UMBRELLA],
    [FallingMotion.WATER_ENTRY, Pose.REST_LAST_FALL],
    [FallingMotion.JUMP_WATER_ENTRY, Pose.WATER_ENTRY],
]);

/** Native actor state. Positions and animation displacement retain the original clip boundaries. */
export class ChroniclesLemming {
    constructor(id, x, y, { direction = 1, state = State.WALKING, pose = Pose.WALK } = {}) {
        this.id = id;
        this.direction = direction;
        this.state = state;
        this.motion = new ChroniclesMotion(x, y);
        this.motion.pose = pose;
        this.motion.phase = true;
        this.fall = { active: false, counter: 0, probeDepth: 0 };
        this.lastStepDepth = 0;
        this.abilities = { umbrella: false, clinging: false };
        this.water = { onSurface: false };
        this.constructionSlope = ConstructionSlope.UPWARD;
        this.diggingSlope = DiggingSlope.VERTICAL;
        this.carriedTool = null;
        this.previousPickup = null;
        this.pendingPickup = null;
        this.enemyInterest = 0;
        this.hypnosisTimer = 0;
        this.contactKind = 0;
        this.rescued = false;
        this.command = null;
        this.nextPose = Pose.NONE;
        this.outside = false;
        this.removed = false;
        this.pendingRemoval = false;
        this.frame = null;
    }

    get origin() {
        return { x: this.motion.originX, y: this.motion.originY };
    }

    /** One original actor update. Drawing never advances this clock. */
    update(world, motions) {
        if (this.removed) return;
        if (this.pendingRemoval) {
            this.removed = true;
            return;
        }
        this.applyFrameEvents(world, motions);
        if (this.removed) return;
        if (this.motion.remaining) {
            this.frame = this.motion.advance();
            return;
        }
        this.motion.commit();
        if (this.state === State.DYING) {
            this.removed = true;
            return;
        }
        consumeActionRequest(this);
        processTurnCommand(this);
        let toolRequest = processToolCommands(this, world);
        if (this.state === State.WALKING && !this.hypnosisTimer)
            queueNearbyPickup(this, world.collisions, world.inventory);
        let dropRequest = processDropCommand(this, world);
        const dropRecovery =
            this.nextPose === Pose.DROP_AHEAD_RECOVERY || this.nextPose === Pose.DROP_FINISH
                ? this.nextPose
                : null;
        if (this.command === Command.BLOCK && this.motion.category === MotionCategory.WALKING) {
            world.objectContacts?.process(this);
            if (this.state === State.BLOCKING) {
                this.state = State.WALKING;
                this.nextPose = Pose.NONE;
            } else if (canStartBlocking(this, world.collisions)) {
                this.state = State.BLOCKING;
                this.nextPose = Pose.BEGIN_BLOCK;
            }
            this.command = null;
        }
        if (
            this.command === Command.SHIMMY &&
            this.state !== State.SHIMMYING &&
            this.motion.pose !== Pose.BEGIN_FALL &&
            [MotionCategory.TOOL_ACTION, MotionCategory.RESTING].includes(this.motion.category)
        ) {
            const decision = chooseShimmyMotion(this, world.collisions);
            this.state = decision.state;
            this.fall.probeDepth = decision.depth;
        }
        const boundary = actorBoundaries(
            this,
            world.collisions.width * COLLISION_CELL_WIDTH,
            world.collisions.height * COLLISION_CELL_HEIGHT,
        );
        this.outside = boundary.outside;
        let deathCues = boundary.deathCues;
        if (!deathCues && this.outside && this.state === State.FALLING && this.motion.x === -12) {
            deathCues++;
        }
        if (deathCues) {
            for (let cue = 0; cue < deathCues; cue++) world.playEffect(ActorSound.DEATH);
            this.state = State.DYING;
            this.removed = true;
            return;
        }
        if (
            this.state === State.GRABBED ||
            this.state === State.HYPNOTIZED ||
            this.state === State.HYPNOSIS_DEATH ||
            this.nextPose === Pose.CAPTURED
        ) {
            this.startGroundMotion(this.nextPose, motions, world);
            this.frame = this.motion.advance();
            return;
        }
        if (this.hypnosisTimer && this.nextPose === Pose.TURN) {
            this.startGroundMotion(Pose.TURN, motions, world);
            this.frame = this.motion.advance();
            return;
        }
        if (this.state === State.TRIGGERED) {
            advanceObjectReaction(this, world, motions);
            this.frame = this.motion.advance();
            return;
        }
        if (this.state === State.JUMPING) {
            if (advanceJump(this, world, motions)) {
                this.frame = this.motion.advance();
                return;
            }
        }
        if (this.state === State.PLANTING_BOMB) {
            this.startGroundMotion(dropRequest ?? dropRecovery ?? Pose.NONE, motions, world);
            this.frame = this.motion.advance();
            return;
        }
        if (this.state === State.CONSTRUCTING) {
            if (advanceConstruction(this, world, motions)) {
                this.frame = this.motion.advance();
                return;
            }
            // Failed construction returns to command processing at the same motion boundary.
            toolRequest = processToolCommands(this, world);
            dropRequest = processDropCommand(this, world);
        }
        if (
            this.state === State.DIGGING ||
            this.state === State.DIG_RECOVERY ||
            this.state === State.DIG_FALLING
        ) {
            if (advanceDigging(this, world, motions)) {
                this.frame = this.motion.advance();
                return;
            }
            toolRequest = processToolCommands(this, world);
            dropRequest = processDropCommand(this, world);
        }
        if (this.state === State.SHIMMYING) {
            if (this.command === Command.SHIMMY) this.command = null;
            else {
                const decision = chooseShimmyMotion(this, world.collisions);
                this.state = decision.state;
                this.fall.probeDepth = decision.depth;
                if (decision.supportContact)
                    world.contactSupport(this.origin.x, this.origin.y - 18);
            }
            const pose =
                this.state === State.FALLING
                    ? Pose.SHIMMY_DROP
                    : [Pose.SHIMMY_BEGIN, Pose.SHIMMY_STEP].includes(this.motion.pose)
                      ? Pose.SHIMMY_STEP
                      : Pose.SHIMMY_BEGIN;
            this.startGroundMotion(pose, motions, world);
            this.frame = this.motion.advance();
            return;
        }
        if (this.state === State.CLIMBING) {
            const decision = chooseClimbingMotion(this, world.collisions);
            this.state = decision.state;
            this.abilities.clinging = decision.clinging;
            this.fall.probeDepth = decision.depth;
            this.command = null;
            let pose = this.state === State.CLIMBING ? Pose.CLIMB_STEP : Pose.CLIMB_FINISH;
            if (this.state === State.FALLING || !this.carriedTool) {
                this.state = State.FALLING;
                pose = Pose.CLIMB_DROP;
                this.direction = -this.direction;
                this.previousPickup = null;
                if (!this.carriedTool) this.abilities.clinging = false;
            }
            this.startGroundMotion(pose, motions, world);
            this.frame = this.motion.advance();
            return;
        }
        if (this.state === State.BLOCKING) {
            const decision = chooseBlockingMotion(this, world.collisions, {
                starting: this.nextPose === Pose.BEGIN_BLOCK,
            });
            this.state = decision.state;
            this.motion.phase = decision.phase;
            this.fall.probeDepth = decision.depth;
            for (const { x, y } of decision.supportContacts) world.contactSupport(x, y);
            this.nextPose = Pose.NONE;
            if (this.state === State.BLOCKING) {
                this.startBlockMotion(decision.pose, motions, world);
                this.frame = this.motion.advance();
                return;
            }
        }
        if (this.state === State.IN_WATER) {
            const decision = chooseWaterMotion(this, world.collisions);
            this.direction = decision.direction;
            this.water.onSurface = decision.onSurface;
            if (decision.discardTool) this.carriedTool = null;
            if (decision.clearPickupReference) this.previousPickup = null;
            this.startWaterMotion(decision.pose, motions, world);
            this.frame = this.motion.advance();
            return;
        }
        if (
            this.state !== State.WALKING &&
            this.state !== State.FALLING &&
            this.state !== State.FLOATING
        )
            throw new Error(`Chronicles actor behavior is not implemented: ${this.state}`);

        const pickupCommand =
            this.state === State.WALKING &&
            (this.command === Command.TAKE_HERE || this.command === Command.TAKE_AHEAD) &&
            (this.motion.category === MotionCategory.FALLING ||
                this.motion.category === MotionCategory.RESTING)
                ? this.command
                : null;
        // Commands are consumed before support checks, even when those checks start a fall.
        if (pickupCommand) this.command = null;

        const wasWalking = this.state === State.WALKING;
        const decision =
            this.state === State.FALLING
                ? chooseFallingMotion(this, world.collisions)
                : this.state === State.FLOATING
                  ? chooseFloatingMotion(this, world.collisions)
                  : chooseWalkingMotion(this, world.collisions, world.objectContacts);
        if (decision.state === State.IN_WATER) {
            this.water.onSurface = this.abilities.umbrella;
            this.abilities.umbrella = false;
        }
        this.state = decision.state;
        this.fall.active = decision.falling;
        this.fall.probeDepth = decision.depth;
        if (decision.pose !== undefined) this.motion.pose = decision.pose;
        if (decision.umbrella !== undefined) this.abilities.umbrella = decision.umbrella;
        if (decision.category !== undefined) this.motion.category = decision.category;
        if (decision.supportContact) world.contactSupport(this.origin.x, this.origin.y + 2);
        let next = requestedPose.get(decision.motion);
        if (next === undefined)
            throw new Error(`Chronicles actor motion is not implemented: ${decision.motion}`);

        let climbingRequest = null;
        if (wasWalking && this.abilities.clinging && this.command !== Command.TURN) {
            const baseState = this.state;
            const climb = chooseClimbingMotion(this, world.collisions);
            this.state = climb.state;
            this.abilities.clinging = climb.clinging;
            this.fall.probeDepth = climb.depth;
            const { category, pose } = this.motion;
            if (category === MotionCategory.TOOL_ACTION && pose !== Pose.CLIMB_STEP) {
                if (this.state === State.CLIMBING && pose !== Pose.CLIMB_BEGIN) {
                    climbingRequest = Pose.CLIMB_BEGIN;
                    this.motion.phase = false;
                } else if (this.state !== State.CLIMBING) this.state = baseState;
            } else if (category === MotionCategory.RESTING) {
                if (this.state === State.CLIMBING) climbingRequest = Pose.RESUME_WALK;
                this.state = baseState;
            } else if (category === MotionCategory.STEPPING_DOWN)
                climbingRequest = Pose.STEP_DOWN_RECOVERY;
            else if (this.state === State.FALLING) this.state = baseState;
        }
        if (this.state === State.WALKING) {
            const attack = toolRequest === Pose.HADOKEN || toolRequest === Pose.HADOKEN_SETTLED;
            if (
                toolRequest &&
                next !== Pose.STEP_DOWN &&
                next !== Pose.BEGIN_FALL &&
                (!attack || next === WalkingMotion.WALK)
            )
                next = toolRequest;
            else if (this.command === Command.SETTLE_FOR_PICKUP && next === Pose.TURN) {
                next = Pose.WALK_TRANSITION;
                this.command = null;
            } else if (pickupCommand) {
                next = pickupCommand === Command.TAKE_HERE ? Pose.TAKE_HERE : Pose.TAKE_AHEAD;
                if (this.motion.pose === Pose.REST || this.motion.pose === Pose.REST_LAND) {
                    next = Pose.RESUME_WALK;
                    this.command = pickupCommand;
                }
            }
        }
        next = turnMotionRequest(this, next, world);
        if (climbingRequest) next = climbingRequest;
        if (dropRequest && this.state === State.WALKING) next = dropRequest;
        if (dropRecovery && next !== Pose.STEP_DOWN && next !== Pose.BEGIN_FALL)
            next = dropRecovery;
        if (this.outside && next === Pose.NONE && this.motion.pose === Pose.SHORT_FALL) {
            next = Pose.FALL;
            this.fall.probeDepth = 2;
        }

        this.startGroundMotion(next, motions, world);
        this.frame = this.motion.advance();
    }

    startGroundMotion(request, motions, world) {
        if (this.state === State.TRIGGERED) {
            advanceObjectReaction(this, world, motions);
            return;
        }
        this.nextPose = Pose.NONE;
        // Overlay 2:dd08 evaluates a landing before selecting its transition animation.
        if (
            fallingPoses.has(this.motion.pose) &&
            request !== Pose.CAPTURED &&
            this.state !== State.GRABBED &&
            !fallingRequests.has(request) &&
            this.state !== State.FLOATING &&
            this.fall.active &&
            !(this.abilities.umbrella && this.fall.counter >= UMBRELLA_FALL_COUNTER)
        ) {
            const resting =
                this.motion.pose === Pose.REST_FALL || this.motion.pose === Pose.REST_LAST_FALL;
            request =
                this.fall.counter < FATAL_FALL_COUNTER
                    ? resting
                        ? Pose.REST_LAND
                        : Pose.LAND
                    : resting
                      ? Pose.REST_SPLAT
                      : this.motion.pose === Pose.JUMP_FALL
                        ? Pose.DIG_SPLAT
                        : Pose.SPLAT;
            this.motion.pose = Pose.NONE;
        }

        if (
            this.motion.pose === Pose.BEGIN_BLOCK ||
            this.motion.pose === Pose.BLOCK ||
            this.motion.pose === Pose.BLOCK_TURN
        ) {
            world.regionUpdates.setBlockerArea(this.motion.x, this.motion.y, false);
            if (this.state === State.FALLING) this.state = State.WALKING;
        }
        if (
            (request === Pose.TURN || request === Pose.STEP_UP) &&
            (this.motion.pose === Pose.BEGIN_BLOCK || this.motion.pose === Pose.BLOCK)
        ) {
            this.startBlockMotion(Pose.BLOCK, motions, world);
            return;
        }
        if (request === Pose.DIG_SPLAT) {
            startDigMotion(this, request, motions, world);
            return;
        }
        if (request === Pose.WATER_ENTRY) {
            this.startWaterMotion(request, motions, world);
            return;
        }
        const { pose: previous, category } = this.motion;
        let pose = request === Pose.NONE ? previous : request;
        if (request === Pose.USE_TOOL) {
            pose =
                category === MotionCategory.WALKING
                    ? Pose.WALK_TRANSITION
                    : category === MotionCategory.TOOL_ACTION
                      ? Pose.PREPARE_TOOL
                      : Pose.TOOL_REST;
        }
        if (request === WalkingMotion.WALK) {
            pose =
                category === MotionCategory.FALLING
                    ? Pose.WALK
                    : category === MotionCategory.STEPPING_DOWN
                      ? Pose.STEP_DOWN_RECOVERY
                      : category !== MotionCategory.WALKING
                        ? this.fall.active
                            ? Pose.REST_LAND
                            : Pose.RESUME_WALK
                        : Pose.WALK_TRANSITION;
            if (previous === Pose.LAND || previous === Pose.LAND_RECOVERY) {
                pose = Pose.WALK;
                this.motion.phase = true;
            } else if (previous === Pose.WALK_TRANSITION || previous === Pose.RESUME_WALK)
                pose = Pose.WALK;
            else if (previous === Pose.SHORT_FALL) pose = Pose.LAND;
            else if (previous === Pose.REST_LAND) pose = Pose.REST;
            else if (previous === Pose.BLOCK || previous === Pose.BEGIN_BLOCK)
                pose = Pose.RELEASE_BLOCK;
            else if (previous === Pose.PREPARE_TOOL) pose = Pose.TOOL_REST;
        } else if (request === Pose.STEP_UP) {
            if (category === MotionCategory.WALKING) pose = Pose.WALK_TRANSITION;
            else if (category === MotionCategory.RESTING) pose = Pose.RESUME_WALK;
            if (
                previous === Pose.LAND ||
                previous === Pose.LAND_RECOVERY ||
                previous === Pose.WALK_TRANSITION ||
                previous === Pose.RESUME_WALK
            )
                pose = Pose.STEP_UP_TRANSITION;
            else if (previous === Pose.STEP_DOWN) pose = Pose.STEP_DOWN_RECOVERY;
            else if (previous === Pose.REST_LAND) pose = Pose.REST;
            else if (previous === Pose.REST) pose = Pose.RESUME_WALK;
        } else if (request === Pose.STEP_DOWN || request === Pose.BEGIN_FALL) {
            if (
                request === Pose.BEGIN_FALL &&
                (this.command === Command.CHOOSE_CONSTRUCTION ||
                    this.command === Command.CHOOSE_DIGGING)
            )
                this.command = null;
            if (
                category === MotionCategory.FALLING &&
                (request === Pose.BEGIN_FALL ||
                    (previous !== Pose.SHORT_FALL && previous !== Pose.STEP_DOWN))
            ) {
                pose = Pose.SHORT_FALL;
                this.state = State.FALLING;
            }
            if (category === MotionCategory.RESTING) {
                if (this.fall.probeDepth === 1) pose = Pose.REST_LAST_FALL;
                else if (this.fall.counter < UMBRELLA_FALL_COUNTER || !this.abilities.umbrella)
                    pose = Pose.REST_FALL;
                else {
                    pose = Pose.UMBRELLA_REST_OPEN;
                    this.state = State.FLOATING;
                }
            }
            if (previous === Pose.BEGIN_FALL || previous === Pose.FALL) {
                pose =
                    request === Pose.BEGIN_FALL || this.fall.probeDepth === 1
                        ? Pose.LAST_FALL
                        : Pose.FALL;
                this.fall.active = true;
            } else if (previous === Pose.LAND || previous === Pose.LAND_RECOVERY) {
                pose = Pose.SHORT_FALL;
                this.state = State.FALLING;
                this.fall.active = true;
            } else if (previous === Pose.STEP_DOWN) {
                this.state = State.FALLING;
                if (this.lastStepDepth >= 3) pose = Pose.LAST_FALL;
                else {
                    pose = Pose.SHORT_FALL;
                    this.fall.probeDepth = 2;
                }
            }
            if (previous === Pose.BLOCK || previous === Pose.BLOCK_TURN) {
                pose = Pose.RELEASE_BLOCK_FALL;
                if (previous === Pose.BLOCK_TURN) {
                    this.direction = this.motion.phase ? -1 : 1;
                    this.previousPickup = null;
                }
            }
        } else if (request === Pose.OPEN_UMBRELLA) {
            if (previous === Pose.FALL) {
                pose = Pose.UMBRELLA_OPEN;
                this.state = State.FLOATING;
            } else if (previous === Pose.REST_FALL) {
                pose = Pose.UMBRELLA_REST_OPEN;
                this.state = State.FLOATING;
            } else if (previous === Pose.UMBRELLA_OPEN || previous === Pose.UMBRELLA_FLOAT)
                pose = Pose.UMBRELLA_FLOAT;
            else if (previous === Pose.UMBRELLA_REST_OPEN || previous === Pose.UMBRELLA_REST_FLOAT)
                pose = Pose.UMBRELLA_REST_FLOAT;
            else if (previous === Pose.UMBRELLA_CLOSE || previous === Pose.UMBRELLA_REST_CLOSE) {
                pose = previous;
                this.state = State.WALKING;
                this.fall.counter = 0;
            }
        } else if (request === Pose.FALL) {
            if (previous === Pose.SHIMMY_STEP || previous === Pose.SHIMMY_DROP) {
                const contact = world.collisions.probeColumn(
                    this.origin.x,
                    this.origin.y - 18,
                    CollisionProbe.SUPPORT_CONTACT,
                );
                if (contact.occupancy & 8) world.contactSupport(this.origin.x, this.origin.y - 18);
            }
            if (
                previous === Pose.REST_FALL ||
                previous === Pose.REST ||
                previous === Pose.REST_TRANSITION
            )
                pose = Pose.REST_FALL;
        } else if (request === Pose.LAST_FALL) {
            if (
                previous === Pose.REST_FALL ||
                previous === Pose.REST ||
                previous === Pose.REST_TRANSITION
            )
                pose = Pose.REST_LAST_FALL;
        } else if (request === Pose.LAND) {
            if (previous === Pose.REST_FALL || previous === Pose.REST_LAST_FALL) {
                pose = Pose.REST_LAND;
                this.fall.active = false;
            }
        } else if (request === Pose.TURN) {
            if (
                category === MotionCategory.FALLING ||
                category === MotionCategory.RESTING ||
                category === MotionCategory.STEPPING_DOWN
            )
                pose = Pose.LAND_RECOVERY;
            else if (category === MotionCategory.JUMPING) pose = Pose.RESUME_WALK;
            else if (this.abilities.clinging && previous !== Pose.TURN_COMMAND)
                pose = Pose.WALK_TRANSITION;
            if (
                previous === Pose.TURN_COMMAND &&
                [
                    MotionCategory.TOOL_ACTION,
                    MotionCategory.RESTING,
                    MotionCategory.STEPPING_DOWN,
                ].includes(category)
            ) {
                const contact = world.collisions.probeColumn(
                    this.origin.x,
                    this.origin.y + 2,
                    CollisionProbe.FALLING_SUPPORT,
                );
                this.fall.probeDepth = contact.occupancy ? 32 - Math.clz32(contact.occupancy) : 0;
                if (this.fall.probeDepth !== 4) pose = Pose.REST_LAST_FALL;
            } else if (previous === Pose.LAND_RECOVERY) pose = Pose.REST_TRANSITION;
            else if (previous === Pose.REST_TRANSITION || previous === Pose.REST_LAND)
                pose = Pose.REST;
            else if (previous === Pose.REST || previous === Pose.REST_STEP) {
                pose = Pose.REST;
                const step = restingStep(this, world.collisions);
                this.fall.probeDepth = step.probeDepth;
                if (step.stepDepth) pose = Pose.REST_STEP;
            } else if (previous === Pose.SHORT_FALL) pose = Pose.LAND;
            else if (previous === Pose.WALK_TRANSITION) pose = Pose.LAND_RECOVERY;
            else if (previous === Pose.STEP_DOWN) pose = Pose.STEP_DOWN_RECOVERY;
        } else if (request === Pose.RELEASE_BLOCK && previous === Pose.BLOCK_TURN) {
            pose = Pose.RELEASE_BLOCK_TURN;
        }
        const depth = this.fall.probeDepth;
        this.motion.pose = pose;
        queueHypnosisEffect(this, world, motions);
        const reactionOffset = creatureReactionOffset(
            pose,
            this.direction,
            world.lemmingStyle,
            this.motion.phase,
        );
        const offset =
            reactionOffset ??
            (pose === Pose.TOOL_REST
                ? toolPreviewMotionOffset(world.toolSelection.preview)
                : groundMotionOffset(
                      pose,
                      this.direction,
                      this.motion.phase,
                      depth,
                      Boolean(this.hypnosisTimer),
                  ));
        const clip = motions.clip(offset);
        this.motion.append(
            clip,
            pose === Pose.FALL ? { repeatFirst: true, count: depth >>> 1 } : {},
        );
        if (pose === Pose.REST || pose === Pose.REST_TRANSITION || pose === Pose.PREPARE_TOOL) {
            this.motion.append(motions.clip(restingCompletionOffset(pose, this.direction)));
            this.motion.category = MotionCategory.RESTING;
            if (pose !== Pose.PREPARE_TOOL) {
                this.direction = -this.direction;
                this.previousPickup = null;
            }
        }
        creatureReactionEvents(this, world);
        if (pose >= Pose.JUMP_LAND_HIGH && pose <= Pose.JUMP_LAND_END)
            this.nextPose = Pose.JUMP_FINISH;
        if (pose === Pose.JUMP_FINISH) this.state = State.WALKING;
        if (pose >= Pose.JUMP_BUMP_BEGIN && pose <= Pose.JUMP_DROP) this.state = State.FALLING;
        if (pose === Pose.JUMP_DROP) this.fall.active = true;
        if (pose === Pose.HADOKEN || pose === Pose.HADOKEN_SETTLED) this.consumeTool();
        if (pose === Pose.SHIMMY_STEP) {
            this.motion.phase = !this.motion.phase;
            this.consumeTool();
            if (!this.carriedTool) this.state = State.FALLING;
        }
        if (pose === Pose.CLIMB_STEP) {
            this.consumeTool();
            this.motion.phase = !this.motion.phase;
        }
        if (pose === Pose.CLIMB_FINISH) {
            this.consumeTool();
            this.abilities.clinging = false;
        }
        if (pose === Pose.DROP_AHEAD) this.nextPose = Pose.DROP_AHEAD_RECOVERY;
        if (pose === Pose.DROP_AHEAD_RECOVERY) this.nextPose = Pose.DROP_FINISH;
        if (pose === Pose.TOOL_REST) {
            if (previous === Pose.PREPARE_TOOL && !world.toolSelection.open)
                world.toolSelection.begin(this);
            if (world.toolSelection.open) this.nextPose = Pose.TOOL_REST;
        }
        if (pose === Pose.PREPARE_TOOL) {
            this.previousPickup = null;
        }
        if (pose === Pose.UMBRELLA_CLOSE || pose === Pose.UMBRELLA_REST_CLOSE) {
            this.motion.append(motions.clip(umbrellaClosingOffset(pose, this.direction)));
            if (pose === Pose.UMBRELLA_CLOSE) this.fall.active = false;
            if (!this.carriedTool) this.abilities.umbrella = false;
        }
        if (pose === Pose.UMBRELLA_OPEN || pose === Pose.UMBRELLA_REST_OPEN) {
            this.consumeTool();
        }
        if (pose === Pose.WALK || (pose === Pose.STEP_UP_TRANSITION && depth <= 2))
            this.motion.phase = !this.motion.phase;
        if (pose === Pose.UMBRELLA_FLOAT || pose === Pose.UMBRELLA_REST_FLOAT)
            this.motion.phase = !this.motion.phase;
        if (pose === Pose.STEP_UP || pose === Pose.STEP_UP_TRANSITION) this.fall.probeDepth = 0;
        if (pose === Pose.STEP_DOWN) {
            this.lastStepDepth = depth;
            this.fall.probeDepth = 0;
        }
        if (pose === Pose.FALL || pose === Pose.REST_FALL)
            this.fall.counter = (this.fall.counter + 2) & 65535;
        if (pose === Pose.SHORT_FALL || pose === Pose.LAST_FALL || pose === Pose.REST_LAST_FALL)
            this.fall.counter = (this.fall.counter + 1) & 65535;
        if (pose === Pose.LAND || pose === Pose.REST_LAND) {
            this.state = State.WALKING;
            this.fall.active = false;
            this.fall.counter = 0;
            this.command = null;
        }
        if (pose === Pose.REST_LAND) this.fall.probeDepth = 0;
        if (pose === Pose.RESUME_WALK || pose === Pose.RESUME_DIG) this.fall.counter = 0;
        if (pose === Pose.SPLAT || pose === Pose.REST_SPLAT) {
            this.state = State.DYING;
            this.command = null;
            world.playEffect(ActorSound.DEATH);
        }
        if (pose === Pose.TURN) {
            this.direction = -this.direction;
            this.motion.phase = true;
            this.previousPickup = null;
        }
        if (pose === Pose.LAND_RECOVERY) {
            this.direction = -this.direction;
            this.previousPickup = null;
        }
        if (
            pose === Pose.RELEASE_BLOCK ||
            pose === Pose.RELEASE_BLOCK_TURN ||
            pose === Pose.RELEASE_BLOCK_FALL
        ) {
            this.state = State.WALKING;
            if (pose === Pose.RELEASE_BLOCK) this.motion.phase = true;
        }
    }

    startBlockMotion(pose, motions, world) {
        this.motion.pose = pose;
        queueHypnosisEffect(this, world, motions);
        this.motion.append(
            motions.clip(blockerMotionOffset(pose, this.direction, this.motion.phase)),
        );
        if (pose === Pose.BLOCK) this.motion.phase = !this.motion.phase;
        if (
            pose === Pose.BLOCK_TURN &&
            ((this.direction > 0 && this.motion.phase) ||
                (this.direction < 0 && !this.motion.phase))
        ) {
            this.direction = -this.direction;
            this.previousPickup = null;
        }
        if (pose === Pose.BEGIN_BLOCK) {
            this.nextPose = Pose.BLOCK;
            world.regionUpdates.setBlockerArea(
                this.origin.x - (this.direction > 0 ? 8 : 0),
                this.origin.y - 14,
                true,
            );
        }
    }

    startWaterMotion(request, motions, world) {
        const { pose: previous } = this.motion;
        let pose = request;
        if (
            this.command === Command.TURN &&
            (previous === Pose.WATER_RECOVERY || previous === Pose.SWIM)
        ) {
            pose = Pose.SWIM_TURN;
            this.command = null;
        }
        if (previous === Pose.CLIMB_OUT) pose = Pose.LEAVE_WATER;
        else if (previous === Pose.WATER_ENTRY) {
            if (pose === Pose.SWIM_TURN && !this.water.onSurface) {
                this.direction = -this.direction;
                this.previousPickup = null;
            }
            if (pose === Pose.DROWN && this.motion.category !== MotionCategory.RESTING)
                this.motion.category = MotionCategory.JUMPING;
            pose = Pose.WATER_RECOVERY;
        } else if (previous === Pose.WATER_RECOVERY && this.water.onSurface)
            this.motion.category = MotionCategory.JUMPING;
        if (
            (pose === Pose.SWIM || pose === Pose.SWIM_TURN || pose === Pose.CLIMB_OUT) &&
            this.carriedTool?.kind !== ToolKind.SWIM
        )
            pose = Pose.DROWN;
        if (previous === Pose.SWIM_TURN && pose === Pose.DROWN)
            this.motion.category = MotionCategory.SWIM_TURN_RECOVERY;

        this.motion.pose = pose;
        queueHypnosisEffect(this, world, motions);
        const offset = waterMotionOffset(
            pose,
            this.direction,
            this.motion.phase,
            this.motion.category,
            this.water.onSurface,
        );
        const entryDeath =
            pose === Pose.WATER_ENTRY && this.motion.category === MotionCategory.JUMPING;
        this.motion.append(motions.clip(offset));
        if (pose === Pose.SWIM) this.motion.phase = !this.motion.phase;
        if (pose === Pose.CLIMB_OUT) {
            this.consumeTool();
            if (this.water.onSurface)
                this.motion.append(motions.clip(shoreCompletionOffset(this.direction)));
            this.water.onSurface = false;
        }
        if (pose === Pose.SWIM_TURN) {
            this.consumeTool();
            this.direction = -this.direction;
            this.previousPickup = null;
        }
        if (pose === Pose.LEAVE_WATER) this.state = State.WALKING;
        if (pose === Pose.WATER_ENTRY) world.playEffect(ActorSound.WATER_ENTRY);
        if (pose === Pose.DROWN || entryDeath) {
            this.state = State.DYING;
            world.playEffect(ActorSound.DEATH);
        }
    }

    consumeTool() {
        if (!this.carriedTool) return;
        this.carriedTool.consume();
        if (this.carriedTool.removed) this.carriedTool = null;
    }

    /** Overlay 2:7c0b transfers tools at specific frames, before advancing the sprite. */
    applyFrameEvents(world, motions) {
        creatureReactionFrameEvents(this, world.collisions);
        attackingFrameEvents(this, world);
        droppingFrameEvents(this, world, motions);
        constructionFrameEvents(this, world, motions);
        diggingFrameEvents(this, world);
        const { pose, remaining } = this.motion;
        const takesHere = pose === Pose.TAKE_HERE && remaining === 7;
        const takesAhead = pose === Pose.TAKE_AHEAD && remaining === 13;
        if ((!takesHere && !takesAhead) || !this.pendingPickup) return;
        const pickup = this.pendingPickup;
        world.inventory.take(this, pickup);
        this.pendingPickup = this.previousPickup = null;
        if (this.carriedTool?.kind === ToolKind.UMBRELLA) this.abilities.umbrella = true;
        else if (this.carriedTool?.kind === ToolKind.CLOCK) {
            this.consumeTool();
            world.rewindClockMinute();
        }
    }
}
