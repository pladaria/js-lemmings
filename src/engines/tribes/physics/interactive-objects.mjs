import { LemmingState } from "../lemming-states.mjs";
const signed = (value) => (value & 0x8000 ? value - 0x10000 : value);

/** L2:3d9b..3ddc. Button numbering and valve registration are independent. */
export function initializeInteractiveObjects(simulation) {
    simulation.valves = [];
    simulation.teleporters = [];
    let button = 0;
    for (const object of simulation.world.objects) {
        if (object.type === 12 && !(object.parameters[3] & 2) && simulation.valves.length < 10)
            simulation.valves.push(object);
        else if (object.type === 13) object.buttonIndex = button++;
        else if (object.type === 14 && simulation.teleporters.length < 10)
            simulation.teleporters.push(object);
        if (object.type === 15) {
            object.fillSystem = simulation.fill.reserve(0, 1);
            if (!object.fillSystem) object.triggered = false;
            else if (simulation.valves.length < 10) simulation.valves.push(object);
        }
        if (object.type === 10) {
            object.springState = 1;
            object.springDirection = 1;
            object.springTimer = 0;
        }
    }
}

/** L2:4015. An outlet obtains another shared emitter when its current one fills. */
export function updateFillOutlet(simulation, object) {
    let system = object.fillSystem;
    if (!system) return;
    if (!object.triggered) {
        system.direction = 1;
        system.phase = "active";
        return;
    }
    if (system.phase === "inactive" || system.count === 78) {
        const next = simulation.fill.reserve(0, 1);
        if (!next) return;
        object.fillSystem = system = next;
    }
    const particle = system.particles[system.count];
    if (particle.x !== 0 || particle.y !== 0) return;
    simulation.fill.emitPair(
        system,
        object.parts[0].x + signed(object.parameters[1]),
        object.parts[0].y + signed(object.parameters[2]),
        system.direction,
    );
}

/** PROCESS:0605. An occupied button cannot toggle its corresponding valve again. */
export function pressValveButton(simulation, lemming, object) {
    if (object.parameters[1] !== 0) return;
    object.parameters[1] = 1;
    const valve = simulation.valves[object.buttonIndex];
    if (!valve) throw new RangeError("Valve button has no registered valve");
    valve.parameters[0] ^= 255;
    valve.triggered = valve.parameters[0] !== 0;
    valve.parts[0].graphic = valve.parameters[valve.parameters[0] === 255 ? 5 : 4];
    simulation.enter(lemming, LemmingState.PRESSING_VALVE, { object });
    simulation.audio.playEffect(42);
}

/** PROCESS:06be. Registered teleporters are paired in placement order. */
export function enterTeleporter(simulation, lemming, object) {
    if (lemming.state === LemmingState.TELEPORTING) return;
    const index = simulation.teleporters.indexOf(object);
    if (index < 0) return;
    const destination = simulation.teleporters[index ^ 1];
    if (!destination) throw new RangeError("Unpaired Tribes teleporter");
    object.triggered = true;
    simulation.enter(lemming, LemmingState.TELEPORTING, { object: destination });
    simulation.audio.playEffect(44);
}

/** PROCESS:3d2e. Play forward at the source, then backward at the destination. */
export function teleportLemming(simulation, lemming) {
    const teleport = lemming.teleport;
    if (teleport.arriving) {
        if (--lemming.animation.frame !== 9) return;
        lemming.x += lemming.direction;
        return simulation.enter(
            lemming,
            teleport.previousState === LemmingState.MAGNETIZING
                ? LemmingState.MAGNETIZING
                : LemmingState.WALKING,
        );
    }
    if (++lemming.animation.frame !== simulation.animationLength(lemming)) return;
    const target = teleport.destination;
    target.triggered = true;
    teleport.arriving = true;
    lemming.x = target.parts[0].x + signed(target.parameters[1]);
    lemming.y = target.parts[0].y + signed(target.parameters[2]);
    simulation.audio.playEffect(44);
}

/** PROCESS:3d0a. Releasing a switch also advances the lemming by one pixel. */
export function finishValvePress(simulation, lemming) {
    if (++lemming.animation.frame !== simulation.animationLength(lemming)) return;
    lemming.interaction.object.parameters[1] = 0;
    lemming.x += lemming.direction;
    simulation.enter(lemming, LemmingState.WALKING);
}

/** PROCESS:0590. A spring catches a lemming only during its oscillating interval. */
export function collideWithSpring(simulation, lemming, object) {
    if (lemming.state === LemmingState.SPRING_CAUGHT) return;
    if (object.springState === 1) object.springState = 2;
    else if (object.springState === 4) object.springState = 5;
    else if (object.springState === 3)
        simulation.enter(lemming, LemmingState.SPRING_CAUGHT, {
            object,
            sprite: object.parameters[4],
        });
}

/** L2:3f37. Extension, twenty oscillations and retraction each have distinct rearming rules. */
export function updateSpring(simulation, object) {
    const state = object.springState;
    if (state < 2) return;
    if (state === 2 || state === 4) {
        object.springDirection = 1;
        const complete = simulation.animateObject(object);
        if (complete) object.springState = 1;
        else if (state === 2 && object.lastAnimationValue >= object.parameters[2])
            beginOscillation(object);
    } else if (state === 5) {
        object.springDirection = -1;
        const complete = simulation.animateObject(object, -1);
        if (complete || object.lastAnimationValue < object.parameters[2]) object.springState = 2;
        else if (object.lastAnimationValue <= object.parameters[3]) beginOscillation(object);
    } else if (state === 3) {
        simulation.animateObject(object, object.springDirection);
        if (--object.springTimer === 0) object.springState = 4;
        else if (
            object.lastAnimationValue > object.parameters[3] ||
            object.lastAnimationValue < object.parameters[2]
        ) {
            object.springDirection = -object.springDirection;
            simulation.animateObject(object, object.springDirection);
        }
    }
}

function beginOscillation(object) {
    object.springState = 3;
    object.springTimer = 20;
}
