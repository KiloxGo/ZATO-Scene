import { drawCover } from "./playbackPainting.js";
export { drawCover } from "./playbackPainting.js";
import type { ProcessingSettings } from "./model";
import { PALETTES } from "./palettes";

function rgb(hex: string) {
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ];
}

type LightField = { key: string; light: Float32Array; gradient: Float32Array; detail: Float32Array };
// Colour sliders never move the picture, so its luminance, edges and local
// detail only need to be measured again when the framing or blur changes.
const lightFields = new WeakMap<HTMLImageElement, LightField>();

function measureLight(image: HTMLImageElement, width: number, height: number, settings: ProcessingSettings): LightField {
  const key = [width, height, settings.blur, settings.zoom, settings.cropX, settings.cropY].join(":");
  const cached = lightFields.get(image);
  if (cached?.key === key) return cached;

  const source = document.createElement("canvas");
  source.width = width;
  source.height = height;
  const ctx = source.getContext("2d", { willReadFrequently: true })!;
  ctx.filter = settings.blur ? `blur(${settings.blur * 0.45}px)` : "none";
  drawCover(ctx, image, 0, 0, width, height, settings);
  const data = ctx.getImageData(0, 0, width, height).data;
  const light = new Float32Array(width * height);
  for (let i = 0, p = 0; i < light.length; i += 1, p += 4) {
    light[i] = data[p] * 0.2126 + data[p + 1] * 0.7152 + data[p + 2] * 0.0722;
  }
  const gradient = new Float32Array(light.length);
  const detail = new Float32Array(light.length);
  for (let y = 0, i = 0; y < height; y += 1) {
    const up = y > 0 ? -width : 0;
    const down = y < height - 1 ? width : 0;
    for (let x = 0; x < width; x += 1, i += 1) {
      const left = light[x > 0 ? i - 1 : i];
      const right = light[x < width - 1 ? i + 1 : i];
      const top = light[i + up];
      const bottom = light[i + down];
      gradient[i] = Math.min(1, (Math.abs(right - left) + Math.abs(bottom - top)) / 118);
      detail[i] = Math.max(-0.12, Math.min(0.12, (light[i] - (left + right + top + bottom) * 0.25) / 255));
    }
  }
  const field = { key, light, gradient, detail };
  lightFields.set(image, field);
  return field;
}

export function processBackground(
  image: HTMLImageElement,
  width: number,
  height: number,
  settings: ProcessingSettings,
) {
  const { light, gradient, detail } = measureLight(image, width, height, settings);
  const output = document.createElement("canvas");
  output.width = width;
  output.height = height;
  const ctx = output.getContext("2d")!;
  const imageData = ctx.createImageData(width, height);
  const data = imageData.data;

  const colors = PALETTES[settings.palette].colors.map(rgb);
  const lastColor = colors.length - 1;
  const palette = new Float64Array(colors.flat());
  const exposure = settings.exposure / 320;
  const contrast = 1 + settings.contrast / 55;
  const bands = Math.max(6, Math.round(10 - settings.threshold / 32)) - 1;
  const edgeStrength = settings.edge / 100 * 0.48;
  const grainStrength = settings.grain / 100;

  // Inlined seeded generator: this loop runs once per pixel and must not allocate.
  let seed = 240228;
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  for (let y = 0, i = 0, p = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1, i += 1, p += 4) {
      let value = (light[i] / 255 - 0.5) * contrast + 0.5 + exposure - gradient[i] * edgeStrength;
      value = value < 0 ? 0 : value > 1 ? 1 : value;

      const banded = Math.round(value * bands) / bands;
      const midtone = 4 * value * (1 - value);
      const grainEnvelope = 0.38 + midtone * 0.62;
      const randomGrain = (random() - 0.5) * grainStrength * 0.3 * grainEnvelope;
      const orderedGrain = ((((x * 3 + y * 5) & 7) / 7) - 0.5) * grainStrength * 0.09 * grainEnvelope;
      value = banded + (value - banded) * 0.22 + randomGrain + orderedGrain + detail[i] * grainStrength * 0.72;
      value = value < 0 ? 0 : value > 1 ? 1 : value;

      if (random() < grainStrength * (0.028 + midtone * 0.058)) {
        const direction = random() < 0.56 ? -1 : 1;
        value += direction * (0.07 + random() * 0.12) * grainEnvelope;
        value = value < 0 ? 0 : value > 1 ? 1 : value;
      }

      const position = Math.min(0.9999, value) * lastColor;
      const index = Math.floor(position);
      const mix = position - index;
      const a = index * 3;
      const b = Math.min(index + 1, lastColor) * 3;
      data[p] = palette[a] + (palette[b] - palette[a]) * mix + 0.5 | 0;
      data[p + 1] = palette[a + 1] + (palette[b + 1] - palette[a + 1]) * mix + 0.5 | 0;
      data[p + 2] = palette[a + 2] + (palette[b + 2] - palette[a + 2]) * mix + 0.5 | 0;
      data[p + 3] = 255;
    }
  }

  ctx.putImageData(imageData, 0, 0);
  return output;
}
