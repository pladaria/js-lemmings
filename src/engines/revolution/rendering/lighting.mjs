import { Blend, MODEL_VERTEX_SIZE } from "../resources/model.mjs";
import { COLUMNS, ROWS } from "../resources/level.mjs";

// 00403f40 stores one light index per pair of adjacent columns.
export function lightAt(lighting, x, y) {
    const row = Math.min(ROWS - 1, Math.max(0, Math.trunc(y)));
    const pair = (Math.trunc(x) & (COLUMNS - 1)) >> 1;
    return lighting.colors[lighting.lightIndices[row * (COLUMNS / 2) + pair]];
}

// 00425e30 and 00426c4b mix the local light with white for hatches and
// balloons. 00469520 only replaces flat RGB on non-additive faces.
export function modelLight(lighting, model) {
    if (!model.lightOrigin) return null;
    const { x, y } = model.lightOrigin;
    return lightAt(lighting, x, y).map((value) => (value + 1) / 2);
}

export function appendBatch(data, batch, light) {
    const start = data.length;
    data.push(...batch.data);
    if (
        !light ||
        !batch.flat ||
        batch.blend === Blend.ADDITIVE ||
        batch.blend === Blend.ALPHA_ADDITIVE
    )
        return;
    for (let i = start + 5; i < data.length; i += MODEL_VERTEX_SIZE) {
        data[i] = light[0];
        data[i + 1] = light[1];
        data[i + 2] = light[2];
    }
}
