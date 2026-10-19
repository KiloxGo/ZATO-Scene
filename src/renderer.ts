import { drawCover, processBackground } from "./imageProcessing";
import { drawBottomMenu, drawSnow } from "./playbackPainting.js";
import { BG_FRAME, STAGE, assetElementSize, isDynamicAsset } from "./model";
import type { AssetElement, AssetMap, EpisodeState, Scene } from "./model";

const TITLE_X_SCALE = 0.87;
const TITLE_FONT = '"Zato Display", "Arial Black", Arial, sans-serif';
const processedCache = new WeakMap<HTMLImageElement, Map<string, HTMLCanvasElement>>();
const episodeCache = new Map<string, HTMLCanvasElement>();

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

function trackedWidth(ctx: CanvasRenderingContext2D, text: string, tracking: number) {
  return Array.from(text).reduce((sum, character) => sum + ctx.measureText(character).width, 0)
    + Math.max(0, Array.from(text).length - 1) * tracking;
}

function fitTitleFont(ctx: CanvasRenderingContext2D, title: string, preferredSize: number, tracking: number) {
  let size = preferredSize;
  while (size > 54) {
    ctx.font = `${size}px ${TITLE_FONT}`;
    if (trackedWidth(ctx, title, tracking) * TITLE_X_SCALE <= 900) break;
    size -= 2;
  }
  return size;
}

function drawTrackedText(ctx: CanvasRenderingContext2D, text: string, startX: number, baseline: number, tracking: number) {
  const characters = Array.from(text);
  const widths = characters.map((character) => ctx.measureText(character).width);
  let x = startX;
  characters.forEach((character, index) => {
    ctx.fillText(character, x, baseline);
    x += widths[index] + tracking;
  });
}

function createEpisodeLayer(state: EpisodeState, scale: number) {
  const clean = document.createElement("canvas");
  clean.width = STAGE.width * scale;
  clean.height = STAGE.height * scale;
  const cleanCtx = clean.getContext("2d")!;
  cleanCtx.scale(scale, scale);
  const title = (state.title || "UNTITLED").toUpperCase();
  const fontSize = fitTitleFont(cleanCtx, title, state.titleSize, state.tracking);
  cleanCtx.font = `${fontSize}px ${TITLE_FONT}`;
  const titleWidth = trackedWidth(cleanCtx, title, state.tracking) * TITLE_X_SCALE;
  const titleLeft = (STAGE.width - titleWidth) / 2;
  const episodeLabel = `[EPISODE ${state.episode || "0"}]`;
  cleanCtx.fillStyle = "#f6f6f4";
  cleanCtx.font = "30px 'Zato Courier', 'Courier New', monospace";
  drawTrackedText(cleanCtx, episodeLabel, titleLeft + 5, 253, 2.4);
  cleanCtx.save();
  cleanCtx.translate(titleLeft, 0);
  cleanCtx.scale(TITLE_X_SCALE, 1);
  cleanCtx.font = `${fontSize}px ${TITLE_FONT}`;
  drawTrackedText(cleanCtx, title, 0, 442, state.tracking);
  cleanCtx.restore();

  const damaged = document.createElement("canvas");
  damaged.width = STAGE.width * scale;
  damaged.height = STAGE.height * scale;
  const ctx = damaged.getContext("2d")!;
  ctx.scale(scale, scale);
  ctx.drawImage(clean, 0, 0, STAGE.width, STAGE.height);
  ctx.globalCompositeOperation = "destination-out";
  const random = seeded(9137 + state.distress * 31 + title.length);
  const damageCount = Math.round(state.distress * 4.8);
  for (let i = 0; i < damageCount; i += 1) {
    const x = titleLeft + random() * titleWidth;
    const y = 278 + random() * 165;
    const wide = random() > 0.76;
    ctx.fillRect(x, y, wide ? 12 + random() * 42 : 1 + random() * 8, 1 + random() * 5);
  }
  for (let x = titleLeft; x < titleLeft + titleWidth; x += 6 + Math.round(random() * 12)) {
    if (random() < state.distress / 120) {
      ctx.fillRect(x, 420 - random() * 12, 2 + random() * 8, 18 + random() * 16);
    }
  }
  cleanCtx.font = "30px 'Zato Courier', 'Courier New', monospace";
  const labelWidth = trackedWidth(cleanCtx, episodeLabel, 2.4);
  for (let i = 0; i < Math.round(state.distress * 0.55); i += 1) {
    ctx.fillRect(titleLeft + 5 + random() * labelWidth, 226 + random() * 29, 1 + random() * 5, 1 + random() * 2);
  }
  ctx.globalCompositeOperation = "source-over";

  const source = document.createElement("canvas");
  source.width = STAGE.width * scale;
  source.height = STAGE.height * scale;
  source.getContext("2d")!.drawImage(damaged, 0, 0);
  const slices = Math.max(0, Math.round(state.slices / 16));
  const rows = [301, 358, 421, 333, 397];
  for (let i = 0; i < slices; i += 1) {
    const y = rows[i % rows.length] + (random() - 0.5) * 5;
    const height = 2 + random() * 8;
    const shift = (random() - 0.5) * state.slices * 0.55;
    ctx.clearRect(titleLeft - 15, y, titleWidth + 30, height);
    ctx.drawImage(source, 0, y * scale, STAGE.width * scale, height * scale, shift, y, STAGE.width, height);
  }
  return damaged;
}

export function renderEpisode(canvas: HTMLCanvasElement, state: EpisodeState, transparent = false) {
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(canvas.width / STAGE.width, 0, 0, canvas.height / STAGE.height, 0, 0);
  ctx.clearRect(0, 0, STAGE.width, STAGE.height);
  if (!transparent) {
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, STAGE.width, STAGE.height);
  }
  const scale = canvas.width / STAGE.width;
  const key = `${scale}:${JSON.stringify(state)}:${document.fonts.check("230px 'Zato Display'")}:${document.fonts.check("30px 'Zato Courier'")}`;
  let layer = episodeCache.get(key);
  if (!layer) {
    layer = createEpisodeLayer(state, scale);
    episodeCache.set(key, layer);
    if (episodeCache.size > 6) episodeCache.delete(episodeCache.keys().next().value!);
  }
  ctx.drawImage(layer, 0, 0, STAGE.width, STAGE.height);
}

function processingKey(scene: Scene, width: number, height: number) {
  return `${width}x${height}:${JSON.stringify(scene.background.processing)}`;
}

function getProcessedBackground(image: HTMLImageElement, scene: Scene, width: number, height: number) {
  let imageCache = processedCache.get(image);
  if (!imageCache) {
    imageCache = new Map();
    processedCache.set(image, imageCache);
  }
  const key = processingKey(scene, width, height);
  const cached = imageCache.get(key);
  if (cached) return cached;
  const processed = processBackground(image, width, height, scene.background.processing);
  imageCache.set(key, processed);
  if (imageCache.size > 8) imageCache.delete(imageCache.keys().next().value!);
  return processed;
}

function drawBackground(ctx: CanvasRenderingContext2D, scene: Scene, assets: AssetMap) {
  if (!scene.background.enabled) return;
  const framed = scene.background.layout === "framed";
  const frame = framed ? BG_FRAME : { x: 0, y: 0, width: STAGE.width, height: STAGE.height };
  const image = scene.background.assetId ? assets.get(scene.background.assetId) : undefined;
  if (image) {
    if (isDynamicAsset(image) || scene.background.processing.treatment === "original") {
      ctx.save();
      ctx.beginPath();
      ctx.rect(frame.x, frame.y, frame.width, frame.height);
      ctx.clip();
      drawCover(ctx, image, frame.x, frame.y, frame.width, frame.height, scene.background.processing);
      ctx.restore();
    } else if (image instanceof HTMLImageElement) {
      ctx.drawImage(getProcessedBackground(image, scene, frame.width, frame.height), frame.x, frame.y);
    }
  }
  if (framed) {
    ctx.strokeStyle = "rgba(205,205,205,.72)";
    ctx.lineWidth = 1.2;
    ctx.strokeRect(frame.x + 0.5, frame.y + 0.5, frame.width - 1, frame.height - 1);
  }
}

function drawContain(
  ctx: CanvasRenderingContext2D,
  image: AssetElement,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  const source = assetElementSize(image);
  const scale = Math.min(width / source.width, height / source.height);
  const drawWidth = source.width * scale;
  const drawHeight = source.height * scale;
  ctx.drawImage(image, x + (width - drawWidth) / 2, y + (height - drawHeight) / 2, drawWidth, drawHeight);
}

function drawSprite(ctx: CanvasRenderingContext2D, component: Scene["sprites"]["items"][number], assets: AssetMap) {
  if (!component.visible || !component.assetId) return;
  const image = assets.get(component.assetId);
  if (!image) return;
  // Original standing sprites are authored on a 720 px-high transparent
  // canvas, so 100% maps one-to-one to the stage height.
  const source = assetElementSize(image);
  const targetHeight = STAGE.height * (component.scale / 100);
  const scale = targetHeight / source.height;
  const width = source.width * scale;
  const anchors = { left: STAGE.width * 0.34, center: STAGE.width * 0.5, right: STAGE.width * 0.66 };
  const centerX = anchors[component.position] + component.offsetX;
  // Original sprites stand on the stage floor. The dialogue box is painted
  // afterwards and masks their lower body instead of pushing them upward.
  const bottom = STAGE.height;
  const x = centerX - width / 2;
  const y = bottom - targetHeight + component.offsetY;
  ctx.save();
  if (component.flipX) {
    ctx.translate(centerX * 2, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(image, x, y, width, targetHeight);
  ctx.restore();
}

function drawSprites(ctx: CanvasRenderingContext2D, scene: Scene, assets: AssetMap) {
  if (!scene.sprites.enabled) return;
  scene.sprites.items.forEach((component) => drawSprite(ctx, component, assets));
}

function drawDialogueText(ctx: CanvasRenderingContext2D, scene: Scene, visibleCharacters: number) {
  if (!scene.dialogue.enabled) return;
  const text = Array.from(scene.dialogue.text).slice(0, Math.max(0, visibleCharacters)).join('');
  const portraitPadding = scene.portrait.enabled ? scene.portrait.size + 40 : 0;
  const maxWidth = 980 - 232 - portraitPadding;
  const lineHeight = scene.dialogue.size * 1.55;
  let baseline = scene.dialogue.y + 69;
  ctx.save();
  ctx.fillStyle = '#f0f0ed';
  ctx.font = `${scene.dialogue.size}px SimSun, 'Songti SC', 'Noto Serif SC', serif`;
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const character of Array.from(paragraph)) {
      const next = line + character;
      if (line && ctx.measureText(next).width > maxWidth) {
        ctx.fillText(line, 266, baseline);
        line = character;
        baseline += lineHeight;
      } else line = next;
    }
    if (line) ctx.fillText(line, 266, baseline);
    baseline += lineHeight;
  }
  ctx.restore();
}

function drawDialogue(ctx: CanvasRenderingContext2D, scene: Scene, assets: AssetMap, visibleCharacters: number) {
  if (!scene.dialogue.enabled) return;
  const boxX = 150;
  const boxY = scene.dialogue.y;
  const boxWidth = 980;
  ctx.fillStyle = "#000";
  ctx.fillRect(boxX, boxY, boxWidth, STAGE.height - boxY);
  ctx.strokeStyle = "rgba(205,205,205,.72)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(boxX + 0.5, STAGE.height);
  ctx.lineTo(boxX + 0.5, boxY + 0.5);
  ctx.lineTo(boxX + boxWidth - 0.5, boxY + 0.5);
  ctx.lineTo(boxX + boxWidth - 0.5, STAGE.height);
  ctx.stroke();

  if (scene.portrait.enabled && scene.portrait.assetId) {
    const portrait = assets.get(scene.portrait.assetId);
    if (portrait) {
      const size = scene.portrait.size;
      const x = scene.portrait.position === "bottom-right" ? boxX + boxWidth - size - 18 : boxX + 18;
      const y = boxY - 10;
      ctx.fillStyle = "#000";
      ctx.fillRect(x - 8, y - 8, size + 16, size + 16);
      ctx.strokeStyle = "rgba(225,225,221,.85)";
      ctx.strokeRect(x - 7.5, y - 7.5, size + 15, size + 15);
      drawContain(ctx, portrait, x, y, size, size);
    }
  }

  if (scene.nameplate.enabled) {
    ctx.font = "29px SimSun, 'Songti SC', serif";
    const name = `[${scene.nameplate.text || "……"}]`;
    const width = Math.max(124, ctx.measureText(name).width + 42);
    const x = boxX + 54;
    const y = boxY - 42;
    ctx.fillStyle = "#000";
    ctx.fillRect(x, y, width, 66);
    ctx.strokeStyle = "rgba(225,225,221,.85)";
    ctx.strokeRect(x + 0.5, y + 0.5, width - 1, 65);
    ctx.fillStyle = "#f0f0ed";
    ctx.fillText(name, x + 20, y + 43);
  }

  drawDialogueText(ctx, scene, visibleCharacters);

  drawBottomMenu(ctx, scene);
}

export type RenderSceneOptions = {
  visibleCharacters?: number;
  timeMs?: number;
  transparentStage?: boolean;
  layer?: "base" | "dialogue";
};

export function renderScene(
  canvas: HTMLCanvasElement,
  scene: Scene,
  assets: AssetMap,
  options: RenderSceneOptions = {},
) {
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(canvas.width / STAGE.width, 0, 0, canvas.height / STAGE.height, 0, 0);
  ctx.clearRect(0, 0, STAGE.width, STAGE.height);
  if (!options.transparentStage) {
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, STAGE.width, STAGE.height);
  }
  if (options.layer !== "dialogue") {
    drawBackground(ctx, scene, assets);

    if (scene.date.enabled) {
      ctx.fillStyle = "rgba(243,243,240,.9)";
      ctx.font = "24px SimSun, 'Songti SC', serif";
      ctx.fillText(scene.date.text, scene.date.x, scene.date.y);
    }

    drawSprites(ctx, scene, assets);
    drawSnow(ctx, scene, options.timeMs ?? 0);
  }
  if (options.layer !== "base") drawDialogue(ctx, scene, assets, options.visibleCharacters ?? Number.POSITIVE_INFINITY);
}
