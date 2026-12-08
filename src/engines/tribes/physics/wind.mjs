const word = (value) => ((value + 0x8000) & 0xffff) - 0x8000;
const biasNegative = (value) => word(value < 0 ? value + 128 : value);
const damp = (value) => word(value - (value >> 2));

const RESPONSES = {
    balloon: { anchor: 20, attenuation: 0, rise: 1 },
    carpet: { anchor: 2, attenuation: 1, lift: true, biasBeforeDrag: true },
    jetpack: { anchor: 5, attenuation: 2, lift: true, biasBeforeDrag: true },
    icarus: { anchor: 6, attenuation: 1 },
    hangGlider: { anchor: 2, attenuation: 3, fall: 1 },
    twister: { anchor: 5, attenuation: 4 },
    parachute: { anchor: 16, attenuation: 1 },
    surfer: { anchor: 8, attenuation: 3 },
};

/** PROCESS:9fa1..a5d2. Fan forces retain the original table angles and fixed-point drag. */
export function advanceWindMotion(lemming, fan, tables, kind, lift = 0) {
    const response = RESPONSES[kind];
    if (!response) throw new RangeError(`Unknown fan response ${kind}`);
    const flight = lemming.flight;
    const dx = lemming.x - fan.x;
    const dy = lemming.y - response.anchor - fan.y;
    const inRange = Math.abs(dx) <= 127 && Math.abs(dy) < 127;
    if (!inRange && !["carpet", "jetpack", "parachute"].includes(kind))
        return finishMotion(lemming, kind, 0, 0);
    let forceX = 0;
    let forceY = 0;
    let validAngle = false;
    if (inRange) {
        const squared = dx * dx + dy * dy;
        const radius = Math.floor(Math.sqrt(squared)) + 1;
        const angle = tables.arcsine[Math.trunc((Math.abs(dy) * 256) / radius)];
        flight.angle = angle;
        const divisor = squared + 1;
        validAngle = divisor > Math.floor(fan.strength / 65536);
        if (kind === "icarus")
            validAngle = fan.strength !== 0 && ((fan.strength & 0xffff) !== 0 || validAngle);
        if (validAngle) {
            const magnitude = Math.floor(fan.strength / divisor);
            if (magnitude > 65535)
                throw new RangeError("Fan impulse exceeds the DOS divisor limit");
            forceX =
                (word(Math.floor((tables.cosine[angle] * magnitude) / 64)) >>
                    response.attenuation) &
                1023;
            forceY =
                (word(Math.floor((tables.sine[angle] * magnitude) / 64)) >> response.attenuation) &
                1023;
            if (dx < 0) forceX = -forceX;
            if (dy < 0) forceY = -forceY;
        }
    }
    if (inRange && !validAngle && !["carpet", "jetpack", "parachute"].includes(kind))
        return finishMotion(lemming, kind, 0, 0);
    let vx = word(flight.vx + forceX);
    let vy = word(flight.vy + forceY - (response.lift ? lift : 0));
    if (response.biasBeforeDrag) {
        vx = biasNegative(vx);
        vy = biasNegative(vy);
    }
    flight.vx = damp(vx);
    flight.vy = damp(vy);
    const stepX = (response.biasBeforeDrag ? flight.vx : biasNegative(flight.vx)) >> 8;
    const stepY = (response.biasBeforeDrag ? flight.vy : biasNegative(flight.vy)) >> 8;
    return finishMotion(lemming, kind, stepX, stepY);
}

function finishMotion(lemming, kind, stepX, stepY) {
    if ((kind === "icarus" || kind === "surfer") && stepX !== 0)
        lemming.direction = Math.sign(stepX);
    let x = lemming.x;
    let y = lemming.y + stepY;
    if (kind === "icarus") {
        x += lemming.direction;
        if (--lemming.flight.liftTicks >= 0) y--;
    } else if (kind === "carpet") x = lemming.x;
    else if (kind === "hangGlider") {
        x += lemming.direction * 2;
        y++;
    } else {
        x += stepX;
        if (kind === "balloon") y--;
    }
    return { x, y };
}

/** PROCESS:3949. Resolve X first, then Y, bouncing only the blocked velocity component. */
export function moveWindBody(terrain, lemming, target) {
    let { x, y } = lemming;
    for (const axis of ["x", "y"]) {
        const current = axis === "x" ? x : y;
        const end = target[axis];
        const direction = Math.sign(end - current);
        for (let position = current; position !== end;) {
            position += direction;
            const nextX = axis === "x" ? position : x;
            const nextY = axis === "y" ? position : y;
            if (terrain.has(nextX, nextY) || terrain.has(nextX, nextY - 10)) {
                const component = axis === "x" ? "vx" : "vy";
                lemming.flight[component] = word(-lemming.flight[component]);
                break;
            }
            if (axis === "x") x = nextX;
            else y = nextY;
        }
    }
    return { x, y };
}
