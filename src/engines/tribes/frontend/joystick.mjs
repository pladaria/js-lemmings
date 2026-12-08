import { TribesScene } from "./scene.mjs";

/** The original calibration waits until the joystick is centered and fire is pressed. */
export class TribesJoystickScene extends TribesScene {
    handleInput(input) {
        if (input.escape) return { screen: "menu" };
        return this.age >= 34 && input.joystickFire ? { screen: "menu", calibrate: true } : null;
    }
    draw() {
        this.background();
        this.write(11, 21, 80);
        return this.surface;
    }
}
