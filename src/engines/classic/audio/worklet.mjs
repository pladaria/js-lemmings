import { AdlibBank } from "./bank.mjs";
import { AdlibPlayer } from "./player.mjs";

class LemmingsAdlibProcessor extends AudioWorkletProcessor {
    constructor(options) {
        super();
        const { archive, bankLayout, musicVolume, effectsVolume } = options.processorOptions;
        this.player = new AdlibPlayer(new AdlibBank(archive, bankLayout), sampleRate, {
            musicVolume,
            effectsVolume,
        });
        this.port.onmessage = ({ data }) => this.player.command(data);
    }
    process(inputs, outputs) {
        const channels = outputs[0];
        if (channels?.length) {
            this.player.render(channels[0]);
            for (let i = 1; i < channels.length; i++) channels[i].set(channels[0]);
        }
        return true;
    }
}

registerProcessor("lemmings-adlib", LemmingsAdlibProcessor);
