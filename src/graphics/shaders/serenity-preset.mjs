import { CRTShader } from "./serenity.mjs";

export const CRT_VERTEX_SHADER = `
attribute vec2 position;
varying vec2 texturePosition;

void main() {
    texturePosition = position * 0.5 + 0.5;
    gl_Position = vec4(position, 0.0, 1.0);
}
`;

export const SERENITY_SETTINGS = Object.freeze({
    scanlineIntensity: 0.22,
    adaptiveIntensity: 0.5,
    brightness: 1.2,
    contrast: 1.1,
    saturation: 1.1,
    bloomIntensity: 0.05,
    bloomThreshold: 0.5,
    rgbShift: 0.57,
    vignetteStrength: 0.25,
    curvature: 0.085,
    flickerStrength: 0,
    time: 0,
    yOffset: 0,
});

// Match the existing fullscreen quad's varying; all fragment effects remain upstream code.
export const SERENITY_FRAGMENT_SHADER = CRTShader.fragmentShader.replaceAll(
    "vUv",
    "texturePosition",
);

export function serenitySourcePoint(x, y) {
    const px = x * 2 - 1;
    const py = y * 2 - 1;
    const factor = 1 + (px * px + py * py) * SERENITY_SETTINGS.curvature * 0.25;
    return { x: (px * factor + 1) * 0.5, y: (py * factor + 1) * 0.5 };
}
