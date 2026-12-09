import { LemmingState } from "../lemming-states.mjs";
import { ObjectGraphicFlags } from "../map-flags.mjs";
import { launchLemming } from "./ballistics.mjs";

const word = (value) => ((value + 32768) & 65535) - 32768;
const node = () => ({
    x: 0,
    y: 0,
    poses: [0, 0, 0, 0, 0],
    heading: 0,
    preciseX: 0,
    preciseY: 0,
    vx: 0,
    vy: 0,
    shift: 0,
    amplitude: 0,
    occupant: null,
});

/** PROCESS:90f6/914d. Five original wave-driven chains, with semantic links and fixed-point motion. */
export class TribesChains {
    constructor(simulation) {
        this.simulation = simulation;
        this.chains = simulation.world.objects
            .filter((object) => object.type === 0)
            .slice(0, 5)
            .map((object, index) => {
                const anchor = object.parts[4];
                const length = Math.max(0, Math.min(9, object.parts.length - 4));
                const root = node();
                root.amplitude = 4;
                const chain = {
                    object,
                    index,
                    length,
                    x: anchor.x,
                    y: anchor.y - 12,
                    phase: 320,
                    targetAmplitude: 4,
                    adjustmentTicks: 8,
                    root,
                    nodes: Array.from({ length }, node),
                };
                object.chain = chain;
                return chain;
            });
    }

    /** PROCESS:91f1/9356. Fan strength changes the root slowly; stored waves drive each link. */
    update() {
        const { tables, fan } = this.simulation;
        for (const chain of this.chains) {
            const force = chainFanForce(chain.x, chain.y - 38, fan, tables);
            chain.targetAmplitude = Math.min(67, force >>> 3) + 4;
            chain.object.parts[1].frame = chain.root.amplitude >>> 3;
            chain.object.parts[1].graphic |= ObjectGraphicFlags.REDRAW;
        }
        for (const chain of this.chains) {
            const root = chain.root;
            let amplitude = root.amplitude;
            if (amplitude !== chain.targetAmplitude) {
                if (--chain.adjustmentTicks === 0) {
                    amplitude =
                        amplitude < chain.targetAmplitude
                            ? Math.min(67, amplitude + 8)
                            : amplitude - 2;
                    chain.adjustmentTicks = 8;
                }
                root.amplitude = Math.max(4, amplitude);
                root.shift = (root.amplitude - 4) >>> 5;
            }
            chain.phase = (chain.phase - root.shift * 2 - tables.chainRates[chain.length]) & 65535;
            let x = 0;
            let y = 0;
            let previous = root;
            root.x = root.y = root.heading = 0;
            for (let index = 0; index < chain.length; index++) {
                const link = chain.nodes[index];
                const wave = tables.chainWave[((chain.phase >>> 1) + index * 8) & 255];
                if (Math.abs(wave) <= 15) {
                    link.shift = previous.shift;
                    link.amplitude = previous.amplitude;
                }
                const before = tables.chainVectors[previous.heading >>> 2];
                x = word(x + before[0]);
                y = word(y + before[1]);
                const bend = word(wave * word((index << link.shift) + link.amplitude));
                const heading = ((bend >> 6) + 4) & 508;
                const after = tables.chainVectors[heading >>> 2];
                x = word(x + after[0]);
                y = word(y + after[1]);
                link.heading = heading;
                link.poses.unshift(heading >>> 3);
                link.poses.pop();
                link.vx = word(x - link.preciseX);
                link.vy = word(y - link.preciseY);
                link.preciseX = x;
                link.preciseY = y;
                link.x = word((x >> 7) + chain.x);
                link.y = word((y >> 7) + chain.y);
                Object.assign(chain.object.parts[index + 4], {
                    x: link.x,
                    y: link.y,
                    frame: link.poses[0],
                });
                previous = link;
            }
        }
    }

    /** PROCESS:93d5/9473. Bounds and per-link rectangles are inclusive and visited in chain order. */
    catch(lemming) {
        const { tables } = this.simulation;
        for (const chain of this.chains) {
            const radius = tables.chainRadius[chain.length];
            if (
                lemming.x < chain.x - radius ||
                lemming.x > chain.x + radius ||
                lemming.y < chain.y + 12 ||
                lemming.y > chain.y + 12 + radius
            )
                continue;
            const tolerance = chain.targetAmplitude >> 4;
            for (const link of chain.nodes) {
                if (
                    lemming.x < link.x + 5 - tolerance ||
                    lemming.x > link.x + 11 + tolerance ||
                    lemming.y < link.y + 10 ||
                    lemming.y > link.y + 22
                )
                    continue;
                link.occupant = lemming;
                lemming.chain = { chain, link };
                followChain(this.simulation, lemming);
                this.simulation.enter(lemming, LemmingState.HOLDING_CHAIN);
                return true;
            }
        }
        return false;
    }

    /** PROCESS:948b. A release launches at most one attached actor per link. */
    release(index) {
        const chain = this.chains[index];
        if (!chain) return;
        const released = new Set();
        this.simulation.audio.playEffect(47);
        for (const lemming of this.simulation.lemmings) {
            const attachment = lemming.chain;
            if (
                lemming.state !== LemmingState.HOLDING_CHAIN ||
                attachment?.chain !== chain ||
                released.has(attachment.link)
            )
                continue;
            released.add(attachment.link);
            launchLemming(
                lemming,
                attachment.link.vx >> 7,
                attachment.link.vy >> 7,
                this.simulation.tables.gravityDelays,
            );
            this.simulation.audio.playEffect(28);
            this.simulation.enter(lemming, LemmingState.LAUNCHED);
        }
    }
}

/** PROCESS:767f. The hands lag behind the current link angle by four stored poses. */
export function followChain(simulation, lemming) {
    const link = lemming.chain.link;
    const pose = link.poses[4] >>> 1;
    lemming.animation.frame = pose;
    const [dx, dy] = simulation.tables.chainHandOffsets[pose];
    lemming.x = link.x + 7 + dx;
    lemming.y = link.y + 12 + dy;
}

/** PROCESS:9b81 returns the unsigned horizontal force, retaining its low-word divisor. */
export function chainFanForce(x, y, fan, tables) {
    const dx = word(x - fan.x);
    const dy = word(y - fan.y);
    const squared = dx * dx + dy * dy;
    const radius = Math.floor(Math.sqrt(squared)) + 1;
    const ratio = Math.trunc((Math.abs(dy) * 256) / radius);
    if (ratio > 256 || fan.strength === 0) return 0;
    const divisor = (squared + 1) & 65535;
    if (divisor <= Math.floor(fan.strength / 65536)) return 0;
    const magnitude = Math.floor(fan.strength / divisor);
    return Math.floor((tables.cosine[tables.arcsine[ratio]] * magnitude) / 64) & 65535;
}
