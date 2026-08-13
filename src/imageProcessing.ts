import { assetElementSize } from "./model";
import type { AssetElement, ProcessingSettings } from "./model";
import { PALETTES } from "./palettes";

function seeded(seed: number) {
  let value = seed >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rgb(hex: string) {
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ];
}

function paletteSample(palette: readonly string[], value: number) {
  const position = Math.max(0, Math.min(0.9999, value)) * (palette.length - 1);
  const index = Math.floor(position);
  const mix = position - index;
  const a = rgb(palette[index]);
  const b = rgb(palette[Math.min(index + 1, palette.length - 1)]);
  return a.map((channel, i) => Math.round(channel + (b[i] - channel) * mix));
}

export function drawCover(
  ctx: CanvasRenderingContext2D,
  image: AssetElement,
  x: number,
  y: number,
  width: number,
  height: number,
  settings: Pick<ProcessingSettings, "zoom" | "cropX" | "cropY">,
) {
  const source = assetElementSize(image);
  const baseScale = Math.max(width / source.width, height / source.height);
  const scale = baseScale * (settings.zoom / 100);
  const drawWidth = source.width * scale;
  const drawHeight = source.height * scale;
  const overflowX = drawWidth - width;
  const overflowY = drawHeight - height;
  const drawX = x - overflowX * (settings.cropX / 100);
  const drawY = y - overflowY * (settings.cropY / 100);
  ctx.drawImage(image, drawX, drawY, drawWidth, drawHeight);
}

export function processBackground(
  image: HTMLImageElement,
  width: number,
  height: number,
  settings: ProcessingSettings,
) {
  const source = document.createElement("canvas");
  source.width = width;
  source.height = height;
  const sourceCtx = source.getContext("2d", { willReadFrequently: true })!;
  sourceCtx.filter = settings.blur ? `blur(${settings.blur * 0.45}px)` : "none";
  drawCover(sourceCtx, image, 0, 0, width, height, settings);

  const imageData = sourceCtx.getImageData(0, 0, width, height);
  const data = imageData.data;
  const light = new Float32Array(width * height);
  for (let i = 0; i < light.length; i += 1) {
    const p = i * 4;
    light[i] = data[p] * 0.2126 + data[p + 1] * 0.7152 + data[p + 2] * 0.0722;
  }

  const palette = PALETTES[settings.palette].colors;
  const random = seeded(240228);
  const exposure = settings.exposure / 320;
  const contrast = 1 + settings.contrast / 55;
  const steps = Math.max(6, Math.round(10 - settings.threshold / 32));
  const edgeStrength = settings.edge / 100;
  const grainStrength = settings.grain / 100;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      const p = i * 4;
      const left = light[y * width + Math.max(0, x - 1)];
      const right = light[y * width + Math.min(width - 1, x + 1)];
      const top = light[Math.max(0, y - 1) * width + x];
      const bottom = light[Math.min(height - 1, y + 1) * width + x];
      const gradient = Math.min(1, (Math.abs(right - left) + Math.abs(bottom - top)) / 118);
      const neighborhood = (left + right + top + bottom) * 0.25;
      const sourceDetail = Math.max(-0.12, Math.min(0.12, (light[i] - neighborhood) / 255));
      let value = light[i] / 255;
      value = (value - 0.5) * contrast + 0.5 + exposure;
      value -= gradient * edgeStrength * 0.48;
      value = Math.max(0, Math.min(1, value));

      const bands = steps - 1;
      const banded = Math.round(value * bands) / bands;
      const midtone = 4 * value * (1 - value);
      const grainEnvelope = 0.38 + Math.max(0, midtone) * 0.62;
      const randomGrain = (random() - 0.5) * grainStrength * 0.3 * grainEnvelope;
      const orderedGrain = ((((x * 3 + y * 5) & 7) / 7) - 0.5) * grainStrength * 0.09 * grainEnvelope;
      const photographicDetail = sourceDetail * grainStrength * 0.72;
      value = banded + (value - banded) * 0.22 + randomGrain + orderedGrain + photographicDetail;
      value = Math.max(0, Math.min(1, value));

      const fleckChance = grainStrength * (0.028 + Math.max(0, midtone) * 0.058);
      if (random() < fleckChance) {
        const direction = random() < 0.56 ? -1 : 1;
        value += direction * (0.07 + random() * 0.12) * grainEnvelope;
        value = Math.max(0, Math.min(1, value));
      }

      const [r, g, b] = paletteSample(palette, value);
      data[p] = r;
      data[p + 1] = g;
      data[p + 2] = b;
      data[p + 3] = 255;
    }
  }

  sourceCtx.putImageData(imageData, 0, 0);
  return source;
}
