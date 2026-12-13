import { ChroniclesSimulation } from "./simulation.mjs";
import { ChroniclesViewport } from "./graphics/viewport.mjs";
import { ChroniclesGameplayGraphics } from "./graphics/gameplay.mjs";
import { ChroniclesGameplayInput } from "./input/gameplay.mjs";
import { ChroniclesStatusBadge } from "./graphics/status-badge.mjs";
import { ChroniclesReplayController } from "./replay/controller.mjs";

/** The active level owns native simulation, logical input, viewport and indexed presentation. */
export class ChroniclesLevelSession {
    constructor(level, common, banks, options = {}) {
        this.tutorial = options.tutorial ?? null;
        this.statusBadge = new ChroniclesStatusBadge(common.pointers, {
            animation: options.statusAnimation,
        });
        this.world = new ChroniclesSimulation(level, common, options);
        this.viewport = new ChroniclesViewport(level);
        this.graphics = new ChroniclesGameplayGraphics(banks, common, level.tribe);
        this.input = new ChroniclesGameplayInput(this.world, this.viewport, this.graphics.toolbar, {
            history: options.inputHistory,
        });
        this.input.tutorial = this.tutorial;
        this.replay = new ChroniclesReplayController(this.input, {
            events: options.replay ?? null,
            adults: options.adults ?? false,
            attract: options.attract ?? false,
            population: this.world.population.unreleased,
        });
    }

    step() {
        if (this.world.finished) return [];
        const audio = this.world.step({ input: () => this.replay.step() });
        this.input.afterStep();
        this.tutorial?.step(this.world);
        return audio;
    }

    retrace() {
        this.statusBadge.retrace({ playing: this.replay.playing, learner: this.world.learner });
    }

    render() {
        return this.graphics.render(this.world, this.viewport, this.input, {
            tutorial: this.tutorial,
            statusBadge: this.statusBadge,
        });
    }
}
