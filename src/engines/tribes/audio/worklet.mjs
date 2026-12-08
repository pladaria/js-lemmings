import { TribesAudioPlayer } from "./player.mjs";

class TribesAmigaProcessor extends AudioWorkletProcessor {
    constructor({ processorOptions }) {
        super();
        const { songs, samples, ...volumes } = processorOptions;
        this.player = new TribesAudioPlayer(songs, samples, sampleRate, volumes);
        this.port.onmessage = ({ data }) => this.player.command(data);
    }
    process(_inputs, outputs) {
        const [left, right] = outputs[0];
        this.player.render(left, right);
        return true;
    }
}
registerProcessor("tribes-amiga", TribesAmigaProcessor);
