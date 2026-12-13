import { ChroniclesFrontendFade, FrontendFadeDirection as Fade } from "./palettes.mjs";
import { ChroniclesFrontendState as State } from "./states.mjs";

/** Options and save sheets overlay the title; full scene changes select a new FPAL palette. */
export function chroniclesMenuUsesFade(previous, next) {
    if (previous === next) return false;
    if (next === State.TITLE) return ![State.OPTIONS, State.SAVES].includes(previous);
    return [State.MAP, State.TRIBE].includes(next);
}

/** Blocking DOS palette passes become presentation updates while simulation/input remain frozen. */
export class ChroniclesFrontendTransition {
    constructor(incoming, outgoing = null) {
        this.incoming = incoming;
        this.outgoing = outgoing;
        this.frame = outgoing ?? incoming;
        this.direction = outgoing ? Fade.OUT : Fade.IN;
        this.fade = new ChroniclesFrontendFade(this.frame.palette, this.direction);
        this.finished = false;
    }

    step() {
        if (this.finished || !this.fade.step()) return;
        if (this.direction === Fade.OUT) {
            this.frame = this.incoming;
            this.direction = Fade.IN;
            this.fade = new ChroniclesFrontendFade(this.frame.palette, Fade.IN);
        } else this.finished = true;
    }

    render() {
        return { ...this.frame, palette: this.fade.colors, paletteBits: 6 };
    }
}
