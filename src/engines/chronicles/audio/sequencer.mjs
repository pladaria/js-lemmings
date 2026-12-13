// HMI's timer callback (resident 0fcd:c2a6), not standard MIDI tempo/PPQN scheduling.
export const HMI_TICK_RATE = 120;
export const HmiController = Object.freeze({
    BRANCH_MARKER: 108,
    LOOP_MARKER: 109,
    GLOBAL_LOOP_COUNT: 110,
    GLOBAL_LOOP_END: 111,
});

/** Native event transport for the HMIMIDIR dialect used by all nine original songs. */
export class ChroniclesHmiSequencer {
    constructor(song, send) {
        this.song = song;
        this.send = send;
        this.tracks = song.tracks.map((track) => ({
            track,
            index: 0,
            elapsed: 0,
            active: true,
            loopCounts: new Map(),
        }));
        this.playing = true;
        this.ticks = 0;
    }

    delta(state) {
        const { events } = state.track;
        const delta = events[state.index].tick - (events[state.index - 1]?.tick ?? 0);
        // The DOS 9dd2 decoder sign-extends its 16-bit delay into the unsigned timer. Preserve
        // that quirk: TUNE005's 35,306-tick gap consequently does not reach its loop marker.
        return ((delta << 16) >> 16) >>> 0;
    }

    restore(state, id) {
        const branch = state.track.branches.find((entry) => entry.id === id);
        if (!branch || !state.active) return;
        state.index = branch.eventIndex;
        state.elapsed = 0;
        const channel = state.track.events[state.index].status & 15;
        this.send(192 | channel, [branch.program]);
        for (let index = 0; index < branch.controllers.length; index += 2)
            this.send(176 | channel, branch.controllers.subarray(index, index + 2));
    }

    event(state, event) {
        const { status, data, type } = event;
        if (status === 255) {
            if (type === 47) state.active = false;
            return;
        }
        if (status >>> 4 === 11) {
            const [controller, value] = data;
            if (controller === HmiController.GLOBAL_LOOP_COUNT) {
                // The preceding loop marker supplies the branch ID; shipped files use 128.
                state.loopCounts.set(state.marker, value);
                return;
            }
            if (controller === HmiController.LOOP_MARKER) {
                state.marker = value;
                return;
            }
            if (controller === HmiController.GLOBAL_LOOP_END) {
                let remaining = state.loopCounts.get(value) ?? 0;
                if (remaining > 0 && remaining < 255) remaining--;
                state.loopCounts.set(value, remaining);
                if (remaining) {
                    for (let index = 1; index < this.tracks.length; index++)
                        this.restore(this.tracks[index], value);
                    return;
                }
                return;
            }
            if (controller === HmiController.BRANCH_MARKER) return;
        }
        this.send(status, data);
    }

    tick() {
        if (!this.playing) return;
        for (const state of this.tracks) {
            if (!state.active) continue;
            state.elapsed++;
            while (state.active && state.elapsed >= this.delta(state)) {
                const event = state.track.events[state.index++];
                state.elapsed = 0;
                this.event(state, event);
            }
        }
        this.ticks++;
        this.playing = this.tracks.some((state) => state.active);
    }
}
