import { ChroniclesAudioPlayer } from "./player.mjs";

class ChroniclesAudioProcessor extends AudioWorkletProcessor {
    constructor({ processorOptions }) {
        super();
        this.player = new ChroniclesAudioPlayer(sampleRate, processorOptions);
        this.port.onmessage = ({ data }) => this.player.command(data);
    }

    process(_inputs, outputs) {
        const [left, right] = outputs[0];
        this.player.render(left, right);
        return true;
    }
}
registerProcessor("chronicles-gus", ChroniclesAudioProcessor);
