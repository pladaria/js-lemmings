// 004664c0 supports both scattered fish and a school around a common point.
export function createSchool({ low, high, clustered, models }) {
    const randomPoint = () => low.map((min, i) => min + Math.random() * (high[i] - min));
    const center = randomPoint();
    const random = () => Math.random() * 2 - 1;
    const fish = models.map(() => ({
        position: clustered
            ? [center[0] + random(), center[1] + random(), center[2] + (low[2] + high[2]) / 2]
            : randomPoint(),
        velocity: [random(), random(), random()],
    }));
    return { low, high, fish };
}

// 00465e10 sums positions and velocities once. 00466860 applies cohesion,
// alignment and separation before advancing each fish in cylinder coordinates.
export function advanceSchool({ low, high, fish }, dt) {
    const positions = [0, 0, 0],
        velocities = [0, 0, 0];
    for (const { position, velocity } of fish) {
        for (let i = 0; i < 3; i++) {
            positions[i] += position[i];
            velocities[i] += velocity[i];
        }
    }
    const others = fish.length - 1;
    for (const { position, velocity } of fish) {
        const separation = [0, 0, 0];
        for (const other of fish) {
            const p = other.position;
            if (p === position) continue;
            const x = position[0] - p[0],
                y = position[1] - p[1],
                z = position[2] - p[2];
            if (x * x + y * y + z * z > 2.75 * 2.75) continue;
            separation[0] += x;
            separation[1] += y;
            separation[2] += z;
        }
        for (let i = 0; i < 3 && others; i++) {
            const center = (positions[i] - position[i]) / others;
            const mean = (velocities[i] - velocity[i]) / others;
            velocity[i] +=
                (center - position[i]) / 16 + (mean - velocity[i]) / 8 + separation[i] / 4;
        }
        const scale =
            4 / Math.max(4, Math.abs(velocity[0]), Math.abs(velocity[1]), Math.abs(velocity[2]));
        velocity[0] *= scale;
        velocity[1] *= scale * 0.8;
        velocity[2] *= scale * 0.6;
        for (let i = 0; i < 3; i++) {
            position[i] += velocity[i] * dt;
            // Small pools can have overlapping margins. Both tests are intentional.
            if (position[i] < low[i]) velocity[i] += 0.5;
            if (position[i] > high[i]) velocity[i] -= 0.5;
        }
    }
}
