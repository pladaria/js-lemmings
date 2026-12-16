// A3D matrices hold three basis vectors followed by the origin.
export function matrix([a, b, c, d, e, f, g, h, i, x, y, z]) {
    return new Float32Array([a, b, c, 0, d, e, f, 0, g, h, i, 0, x, y, z, 1]);
}

export function partTransform(part, elapsed, clip = 0) {
    const rotation = part.model?.clips[clip]?.rotations.find((r) => r.node === part.index);
    if (rotation) {
        const angle = elapsed * rotation.turnsPerSecond * 2 * Math.PI;
        const c = Math.cos(angle),
            s = Math.sin(angle);
        const axes = [
            // Heading, pitch and roll use Y, X and Z respectively.
            [c, 0, -s, 0, 1, 0, s, 0, c],
            [1, 0, 0, 0, c, s, 0, -s, c],
            [c, s, 0, -s, c, 0, 0, 0, 1],
        ];
        return compose(part.rest, matrix([...axes[rotation.axis], 0, 0, 0]));
    }
    const track = part.tracks?.[clip];
    if (!track) return part.rest;
    let index = 0;
    while (index + 1 < track.length && track[index + 1].time <= elapsed) index++;
    const key = track[index];
    const next = track[index + 1] ?? key;
    const fraction = key === next ? 0 : Math.max(0, (elapsed - key.time) / (next.time - key.time));
    const interpolate = (from, to, sign = 1) =>
        from.map((v, i) => v + (sign * to[i] - v) * fraction);
    // Opposite quaternion signs can describe the same pose. Use the short arc.
    const dot = key.rotation.reduce((sum, v, i) => sum + v * next.rotation[i], 0);
    const q = interpolate(key.rotation, next.rotation, dot < 0 ? -1 : 1);
    const length = Math.hypot(...q);
    const [w, x, y, z] = q.map((v) => v / length);
    const [sx, sy, sz] = interpolate(key.scale, next.scale);
    return matrix([
        sx * (1 - 2 * (y * y + z * z)),
        sx * 2 * (x * y + w * z),
        sx * 2 * (x * z - w * y),
        sy * 2 * (x * y - w * z),
        sy * (1 - 2 * (x * x + z * z)),
        sy * 2 * (y * z + w * x),
        sz * 2 * (x * z + w * y),
        sz * 2 * (y * z - w * x),
        sz * (1 - 2 * (x * x + y * y)),
        ...interpolate(key.position, next.position),
    ]);
}

// A3D children (e.g. the lever knob) inherit the animated transform of their parent.
export function compose(parent, child) {
    const result = new Float32Array(16);
    for (let column = 0; column < 16; column += 4) {
        for (let row = 0; row < 4; row++) {
            for (let k = 0; k < 4; k++)
                result[column + row] += parent[k * 4 + row] * child[column + k];
        }
    }
    return result;
}

// 0046b57f sorts the transparent group's children by camera-space Z plus
// the offset stored in Object 09. The camera translation is common to all keys.
export function sortOverlay(parts, angle, pitch) {
    const dx = Math.sin(angle) * Math.cos(pitch);
    const dy = -Math.sin(pitch);
    const dz = -Math.cos(angle) * Math.cos(pitch);
    for (const part of parts) {
        if (part.parent) {
            // A child (e.g. the windmill blades) draws with its parent.
            part.sortDepth = part.parent.sortDepth;
            continue;
        }
        const [x, y, z] = part.origin;
        part.sortDepth = x * dx + y * dy + z * dz + part.sortBias;
    }
    parts.sort((a, b) => b.sortDepth - a.sortDepth || a.index - b.index);
}

// Each material key stores UV at the start of the interval and a signed
// delta through it. Interpolating endpoints would run backwards at a seam.
export function materialOffset(keys, time) {
    let low = 0,
        high = keys.length - 1;
    while (low < high) {
        const mid = (low + high) >> 1;
        if (time < keys[mid].time) high = mid;
        else low = mid + 1;
    }
    const start = low ? keys[low - 1].time : 0;
    const {
        time: end,
        channels: [u, v, du, dv],
    } = keys[low];
    const t = end > start ? Math.max(0, Math.min(1, (time - start) / (end - start))) : 0;
    return [u + t * du, -v - t * dv];
}

export function effectFrame(effect, elapsed) {
    const { frames, duration } = effect.clip;
    const index = Math.floor(((elapsed % duration) * frames.length) / duration);
    const [frame] = frames[index];
    const { left, top, width, height } = frame;
    return [
        (left + 0.5) / effect.width,
        1 - (top + height - 0.5) / effect.height,
        (width - 1) / effect.width,
        (height - 1) / effect.height,
    ];
}
