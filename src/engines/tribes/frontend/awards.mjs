import { TribesScene } from "./scene.mjs";

const PIECE_TRIBES = [10, 8, 5, 3, 0, 6, 4, 7, 1, 11, 9, 2];
const BACK_ORDER = [0, 4, 7, 11, 1, 9, 5, 3, 8, 2, 6, 10];
const FRONT_X = [122, 166, 160, 182, 135, 160, 151, 93, 75, 64, 64, 82];
const FRONT_Y = [5, 7, 26, 64, 86, 112, 135, 114, 96, 82, 48, 14];
const BACK_X = [118, 25, 152, 181, 150, 68, 123, 76, 96, 211, 184, -6];
const BACK_Y = [72, 92, 110, 103, 56, 102, 113, 62, 8, 108, 99, 20];
const FLIGHT_X = [-41, 69, 169, 279, 281, 169, 66, -56, -166, -253, -261, -141];
const FLIGHT_Y = [-307, -307, -266, -128, 92, 256, 297, 307, 251, 113, -113, -266];

/** AWARD.GAL: assemble the talisman, then fly in the newly earned tribe piece. */
export class TribesAwardsScene extends TribesScene {
    constructor(art, text, progress, { tribe = -1 } = {}) {
        super(art, text, { fadeDelay: 25 });
        this.medals = PIECE_TRIBES.map((id) => progress.tribeMedal(id));
        this.awardedPiece = PIECE_TRIBES.indexOf(tribe);
        this.reveal = [];
        let tick = 150;
        for (let piece = 0; piece < 12; piece++) {
            this.reveal[piece] = tick;
            if (this.medals[piece] && piece !== this.awardedPiece) tick += 16;
        }
        this.flightStart = tick + 2;
        this.finishAt = this.flightStart + (tribe === -1 ? 60 : 322);
    }

    handleInput(input) {
        if (input.escape || (this.age >= this.finishAt && input.leftHeld))
            return { screen: "completion-check" };
        return null;
    }

    playAudio(audio) {
        for (let piece = 0; piece < 12; piece++) {
            if (!this.medals[piece]) continue;
            // Amiga 26f9a..26fda plays the new piece's fanfare after its flight.
            const at = piece === this.awardedPiece ? this.flightStart + 81 : this.reveal[piece];
            if (this.age === at) audio.playFanfare(this.medals[piece]);
        }
    }

    draw() {
        this.background();
        for (let index = 0; index < BACK_ORDER.length; index++) {
            if (this.age < index + 5) continue;
            const piece = BACK_ORDER[index];
            if (piece === this.awardedPiece || this.medals[piece]) continue;
            this.sprite(1, BACK_X[piece] + 10, BACK_Y[piece] + 25, piece, { colorOffset: 24 });
        }
        for (let piece = 0; piece < 12; piece++) {
            const medal = this.medals[piece];
            if (!medal) continue;
            const colorOffset = medal === 3 ? 16 : medal === 2 ? 8 : 0;
            if (piece === this.awardedPiece) {
                if (this.age < this.flightStart) continue;
                const phase = Math.max(0, 80 - (this.age - this.flightStart));
                this.sprite(
                    0,
                    FRONT_X[piece] + Math.trunc((FLIGHT_X[piece] * phase) / 128),
                    FRONT_Y[piece] + Math.trunc((FLIGHT_Y[piece] * phase) / 256),
                    piece,
                    { colorOffset },
                );
            } else if (this.age >= this.reveal[piece])
                this.sprite(0, FRONT_X[piece], FRONT_Y[piece], piece, { colorOffset });
        }
        return this.surface;
    }
}
