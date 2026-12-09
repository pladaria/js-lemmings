import { LemmingState } from "../lemming-states.mjs";
import { launchLemming } from "./ballistics.mjs";

const signedVelocity = (value) => (value < 0x8000 ? value : value - 0x10000);

/** PROCESS:05c3. One-shot launchers and continuously enabled launchers use different gates. */
export function collideWithLauncher(simulation, lemming, object) {
    if (lemming.stateId === 25) return;
    const [, horizontal, vertical, flags] = object.parameters;
    if (flags & 2) {
        if (object.triggered) return;
        object.triggered = true;
    } else if (!object.triggered) return;
    const vx = signedVelocity(horizontal) * (flags & 1 ? 1 : lemming.direction);
    simulation.launch(lemming, vx, signedVelocity(vertical));
}

/** PROCESS:063e. The trampoline's center gives a stronger impulse than its outer two pixels. */
export function collideWithTrampoline(simulation, lemming, object) {
    if (object.triggered) return;
    if (lemming.state === LemmingState.FALLING) {
        simulation.enter(lemming, LemmingState.JUMPING);
        launchLemming(lemming, lemming.direction * 2, 3, simulation.tables.gravityDelays);
    } else if (
        ![LemmingState.JUMPING, LemmingState.LAUNCHED, LemmingState.HOPPING].includes(lemming.state)
    )
        return;
    const edgeDistance = Math.min(lemming.x & 15, 15 - (lemming.x & 15));
    const forward = edgeDistance <= 1 ? 1 : 2;
    const rise = edgeDistance <= 1 ? 4 : edgeDistance <= 4 ? 5 : 6;
    object.triggered = true;
    launchLemming(
        lemming,
        lemming.motion.vx + forward * lemming.direction,
        -rise,
        simulation.tables.gravityDelays,
    );
}
