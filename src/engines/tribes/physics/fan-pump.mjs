/** L2:295a..29fd. Winding and unwinding have distinct phases, cursor frames and resume tables. */
export class TribesFanPump {
    constructor(tables) {
        this.tables = tables;
        this.phase = 0;
        this.unwinding = false;
        this.frame = 0;
        this.strength = 0;
    }

    update(active, held) {
        if (!active) {
            this.strength = 0;
            return;
        }
        const pump = this.tables.fanPump;
        if (held) {
            if (this.unwinding) this.phase = pump.resumePhases[this.phase >> 1] * 2;
            else if (++this.phase === 76) this.phase = 72;
            this.unwinding = false;
            this.frame = pump.windingFrames[this.phase >> 1];
        } else {
            if (!this.unwinding) this.phase = pump.releasePhases[this.phase >> 1] * 2;
            else this.phase = Math.max(0, this.phase - 1);
            this.unwinding = true;
            this.frame = pump.unwindingFrames[this.phase >> 1];
        }
        this.strength = this.tables.fanStrengths[pump.strengthOffsets[this.phase >> 1] >> 2];
    }
}
