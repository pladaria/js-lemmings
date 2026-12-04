/** Silent audio boundary. Replace these methods to add music and effects. */
export class AudioStub {
    constructor() {
        this.mode = 3;
        this.track = null;
    }
    effect(name) {
        this.lastEffect = name;
    }
    playMusic(track) {
        this.track = track;
    }
    stop() {
        this.track = null;
    }
}
