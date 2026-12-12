import { ChroniclesReplay } from "./recording.mjs";
import { ReplayCommand } from "./commands.mjs";
import { ChroniclesKey } from "../input/keys.mjs";

/** Original 1b99/0dac/95e1 policy, expressed as native input and timeline state. */
export class ChroniclesReplayController {
    constructor(input, { events = null, adults = false, attract = false, population } = {}) {
        Object.assign(this, { input, adults, attract });
        this.tape = new ChroniclesReplay(events ?? []);
        this.input.entryPopulation = population;
        if (events !== null) this.tape.rewind();
        else this.tape.record({ type: ReplayCommand.POPULATION, count: population });
    }

    get playing() {
        return this.tape.playing;
    }

    finish({ terminal = false } = {}) {
        if (terminal) this.tape.index--;
        // 977c removes the terminating R before a player can extend the recorded prefix.
        this.tape.events.length = this.tape.index;
        this.tape.playing = false;
        if (!this.adults) this.input.world.learner = true;
        if (this.attract) this.input.requests.push({ type: "end-demonstration" });
    }

    live(command) {
        if (this.playing && this.attract) {
            this.finish();
            return;
        }
        const wasPlaying = this.playing;
        const retained = this.input.applyCommand(command);
        const restart =
            command.type === ReplayCommand.KEY && command.scanCode === ChroniclesKey.REPLAY;
        const exiting =
            command.type === ReplayCommand.KEY && command.scanCode === ChroniclesKey.ESCAPE;
        if (wasPlaying && (restart || exiting || retained)) this.finish();
        // Original pause/speed/audio controls undo the provisional record and do not take over
        // playback. Ordinary actions are recorded even when the actor cannot accept them.
        if (!this.playing && retained && !exiting) this.tape.record(command);
    }

    playback() {
        if (this.input.requests.some(({ type }) => ["restart", "exit"].includes(type))) return;
        while (this.playing) {
            const event = this.tape.next();
            if (!event) {
                if (!this.playing) this.finish();
                break;
            }
            if (event.type === ReplayCommand.KEY && event.scanCode === ChroniclesKey.REPLAY) {
                this.finish({ terminal: true });
                break;
            }
            this.input.applyCommand(event, { replaying: true });
            if (this.input.requests.some(({ type }) => type === "exit")) {
                this.finish();
                break;
            }
        }
    }

    step() {
        this.input.step({
            onCommand: (command) => this.live(command),
            playback: () => this.playback(),
        });
        this.tape.advance(this.input.world);
    }

    recording() {
        const end = this.playing ? this.tape.index : this.tape.events.length;
        return {
            tick: this.tape.tick,
            events: this.tape.events.slice(0, end).map((event) => ({ ...event })),
        };
    }

    snapshot() {
        return this.tape.events.map((event) => ({ ...event }));
    }
}
