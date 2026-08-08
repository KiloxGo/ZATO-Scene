"use client";

import { ChangeEvent, useCallback, useEffect, useRef, useState } from "react";

type Mode = "episode" | "dialogue";
type PaletteName = keyof typeof PALETTES;

type StudioState = {
  palette: PaletteName;
  exposure: number;
  contrast: number;
  threshold: number;
  grain: number;
  edge: number;
  blur: number;
  zoom: number;
  cropX: number;
  cropY: number;
  episode: string;
  title: string;
  titleSize: number;
  tracking: number;
  distress: number;
  slices: number;
  date: string;
  dateX: number;
  dateY: number;
  dialogue: string;
  dialogueSize: number;
  dialogueY: number;
  showMenu: boolean;
};

const STAGE = { width: 1280, height: 720 };
const BG_FRAME = { x: 150, y: 91, width: 980, height: 406 };

const PALETTES = {
  ultraviolet: {
    label: "紫蓝",
    colors: [
      "#000000",
      "#0d0b1a",
      "#2f2b45",
      "#46425c",
      "#4642b7",
      "#7b77a1",
      "#b9b5cf",
      "#d0cce6",
      "#fefeff",
    ],
    tuning: { exposure: 16, contrast: 78, threshold: 62, grain: 72, edge: 58, blur: 0 },
  },
  coldblue: {
    label: "蓝白",
    colors: ["#000000", "#061329", "#18466f", "#5e93ba", "#c2dded", "#eef9ff"],
    tuning: { exposure: 32, contrast: 68, threshold: 60, grain: 61, edge: 56, blur: 0 },
  },
  violet: {
    label: "深紫",
    colors: ["#000000", "#090712", "#211d32", "#38334d", "#403790", "#70688d", "#a49db7", "#d4cce4"],
    tuning: { exposure: 7, contrast: 86, threshold: 72, grain: 75, edge: 65, blur: 0 },
  },
  lavender: {
    label: "淡紫",
    colors: ["#000000", "#171426", "#4e4679", "#9189c4", "#d3cdf2", "#faf7ff"],
    tuning: { exposure: 38, contrast: 58, threshold: 48, grain: 76, edge: 38, blur: 0 },
  },
  amber: {
    label: "棕金",
    colors: ["#000000", "#1c0e03", "#4a2a09", "#94611f", "#d0a25c", "#fff0c4"],
    tuning: { exposure: 19, contrast: 77, threshold: 58, grain: 57, edge: 61, blur: 0 },
  },
  sepia: {
    label: "暖褐",
    colors: ["#000000", "#20140b", "#4f3520", "#8d6d49", "#c7ae84", "#f3ead9"],
    tuning: { exposure: 23, contrast: 63, threshold: 53, grain: 49, edge: 48, blur: 0 },
  },
  amberBlur: {
    label: "暖金",
    colors: ["#000000", "#241004", "#673610", "#ae6c22", "#e4b26a", "#fff1cc"],
    tuning: { exposure: 25, contrast: 62, threshold: 45, grain: 34, edge: 26, blur: 5 },
  },
  olive: {
    label: "黄绿",
    colors: ["#000000", "#111305", "#363a13", "#6b702d", "#b0b572", "#f4f5ce"],
    tuning: { exposure: 16, contrast: 82, threshold: 68, grain: 60, edge: 62, blur: 0 },
  },
  corridor: {
    label: "冷绿",
    colors: ["#000000", "#07130a", "#173720", "#3e7247", "#97b891", "#eff6e8"],
    tuning: { exposure: 14, contrast: 87, threshold: 70, grain: 56, edge: 69, blur: 0 },
  },
  cyan: {
    label: "青蓝",
    colors: ["#000000", "#06171a", "#123f45", "#3b7b7d", "#9ac8c6", "#edfafa"],
    tuning: { exposure: 12, contrast: 84, threshold: 67, grain: 66, edge: 71, blur: 0 },
  },
  pink: {
    label: "粉紫",
    colors: ["#000000", "#220914", "#5d1736", "#a2466b", "#df91ac", "#ffe8f0"],
    tuning: { exposure: 17, contrast: 79, threshold: 63, grain: 62, edge: 58, blur: 0 },
  },
  iceRose: {
    label: "玫红",
    colors: ["#000000", "#2a1016", "#713341", "#b96f7d", "#ecc0c5", "#fff4f5"],
    tuning: { exposure: 36, contrast: 61, threshold: 50, grain: 78, edge: 39, blur: 0 },
  },
  alert: {
    label: "红色",
    colors: ["#000000", "#260404", "#6d0c0b", "#bd2520", "#ef6a5f", "#ffe1dc"],
    tuning: { exposure: 8, contrast: 94, threshold: 78, grain: 73, edge: 76, blur: 0 },
  },
  sunset: {
    label: "橙红",
    colors: ["#000000", "#26070d", "#6a1721", "#ba4932", "#e69a55", "#fff0c8"],
    tuning: { exposure: 13, contrast: 80, threshold: 61, grain: 52, edge: 55, blur: 0 },
  },
  skygray: {
    label: "灰白",
    colors: ["#000000", "#191a20", "#494b57", "#878993", "#c9cbd0", "#f7f8fa"],
    tuning: { exposure: 30, contrast: 58, threshold: 55, grain: 64, edge: 44, blur: 0 },
  },
  mono: {
    label: "黑白",
    colors: ["#000000", "#121212", "#3a3a3a", "#7d7d7d", "#c9c9c9", "#ffffff"],
    tuning: { exposure: 21, contrast: 88, threshold: 74, grain: 70, edge: 72, blur: 0 },
  },
  pulse: {
    label: "白色",
    colors: ["#000000", "#050505", "#202020", "#777777", "#ededed", "#ffffff"],
    tuning: { exposure: 43, contrast: 100, threshold: 92, grain: 82, edge: 87, blur: 0 },
  },
} as const;

const DEFAULT_STATE: StudioState = {
  palette: "ultraviolet",
  exposure: 27,
  contrast: 72,
  threshold: 62,
  grain: 64,
  edge: 58,
  blur: 0,
  zoom: 100,
  cropX: 50,
  cropY: 50,
  episode: "2",
  title: "MARINA",
  titleSize: 230,
  tracking: 0,
  distress: 62,
  slices: 46,
  date: "十二月 三十一日",
  dateX: 150,
  dateY: 66,
  dialogue: "那是一片白，是纯粹的人造白——但那光里没有力量，没有实质可信。那里没有任何能触动我的东西。它就像不存在一样。",
  dialogueSize: 24,
  dialogueY: 520,
  showMenu: true,
};

const MODES: { id: Mode; label: string }[] = [
  { id: "episode", label: "章节标题" },
  { id: "dialogue", label: "对话界面" },
];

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

function drawCover(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  width: number,
  height: number,
  state: StudioState,
) {
  const baseScale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const scale = baseScale * (state.zoom / 100);
  const drawWidth = image.naturalWidth * scale;
  const drawHeight = image.naturalHeight * scale;
  const overflowX = drawWidth - width;
  const overflowY = drawHeight - height;
  const x = -overflowX * (state.cropX / 100);
  const y = -overflowY * (state.cropY / 100);
  ctx.drawImage(image, x, y, drawWidth, drawHeight);
}

function processBackground(image: HTMLImageElement, state: StudioState) {
  const { width, height } = BG_FRAME;
  const source = document.createElement("canvas");
  source.width = width;
  source.height = height;
  const sourceCtx = source.getContext("2d", { willReadFrequently: true })!;
  sourceCtx.filter = state.blur ? `blur(${state.blur * 0.45}px)` : "none";
  drawCover(sourceCtx, image, width, height, state);

  const imageData = sourceCtx.getImageData(0, 0, width, height);
  const data = imageData.data;
  const light = new Float32Array(width * height);
  for (let i = 0; i < light.length; i += 1) {
    const p = i * 4;
    light[i] = data[p] * 0.2126 + data[p + 1] * 0.7152 + data[p + 2] * 0.0722;
  }

  const palette = PALETTES[state.palette].colors;
  const random = seeded(240228);
  const exposure = state.exposure / 320;
  const contrast = 1 + state.contrast / 55;
  const steps = Math.max(6, Math.round(10 - state.threshold / 32));
  const edgeStrength = state.edge / 100;
  const grainStrength = state.grain / 100;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      const p = i * 4;
      const left = light[y * width + Math.max(0, x - 1)];
      const right = light[y * width + Math.min(width - 1, x + 1)];
      const top = light[Math.max(0, y - 1) * width + x];
      const bottom = light[Math.min(height - 1, y + 1) * width + x];
      const gradient = Math.min(1, (Math.abs(right - left) + Math.abs(bottom - top)) / 118);
      let value = light[i] / 255;
      value = (value - 0.5) * contrast + 0.5 + exposure;
      value -= gradient * edgeStrength * 0.48;
      value = Math.max(0, Math.min(1, value));

      // Preserve the archive's broad posterised bands while laying dense,
      // fine-grained toner texture across the tones inside them.
      const bands = steps - 1;
      const banded = Math.round(value * bands) / bands;
      const midtone = 4 * value * (1 - value);
      const grainEnvelope = 0.38 + Math.max(0, midtone) * 0.62;
      const randomGrain = (random() - 0.5) * grainStrength * 0.34 * grainEnvelope;
      const orderedGrain = ((((x * 3 + y * 5) & 7) / 7) - 0.5) * grainStrength * 0.09 * grainEnvelope;
      value = banded + (value - banded) * 0.22 + randomGrain + orderedGrain;
      value = Math.max(0, Math.min(1, value));

      // A smaller population of stronger flecks gives the printed, snowy grain
      // visible in the game's midtones without turning highlights into black salt.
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

const TITLE_X_SCALE = 0.87;

function trackedWidth(ctx: CanvasRenderingContext2D, text: string, tracking: number) {
  return Array.from(text).reduce((sum, character) => sum + ctx.measureText(character).width, 0)
    + Math.max(0, Array.from(text).length - 1) * tracking;
}

function fitTitleFont(ctx: CanvasRenderingContext2D, title: string, preferredSize: number, tracking: number) {
  let size = preferredSize;
  while (size > 54) {
    ctx.font = `${size}px "Arial Black", Arial, sans-serif`;
    if (trackedWidth(ctx, title, tracking) * TITLE_X_SCALE <= 900) break;
    size -= 2;
  }
  return size;
}

function drawTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  startX: number,
  baseline: number,
  tracking: number,
) {
  const characters = Array.from(text);
  const widths = characters.map((char) => ctx.measureText(char).width);
  let x = startX;
  characters.forEach((char, index) => {
    ctx.fillText(char, x, baseline);
    x += widths[index] + tracking;
  });
}

function createEpisodeLayer(state: StudioState) {
  const clean = document.createElement("canvas");
  clean.width = STAGE.width;
  clean.height = STAGE.height;
  const cleanCtx = clean.getContext("2d")!;
  const title = (state.title || "UNTITLED").toUpperCase();
  const fontSize = fitTitleFont(cleanCtx, title, state.titleSize, state.tracking);
  cleanCtx.font = `${fontSize}px "Arial Black", Arial, sans-serif`;
  const rawTitleWidth = trackedWidth(cleanCtx, title, state.tracking);
  const titleWidth = rawTitleWidth * TITLE_X_SCALE;
  const titleLeft = (STAGE.width - titleWidth) / 2;
  const episodeLabel = `[EPISODE ${state.episode || "0"}]`;
  cleanCtx.fillStyle = "#f6f6f4";
  cleanCtx.textAlign = "left";
  cleanCtx.font = "30px 'Zato Courier', 'Courier New', monospace";
  drawTrackedText(cleanCtx, episodeLabel, titleLeft + 5, 253, 2.4);
  cleanCtx.save();
  cleanCtx.translate(titleLeft, 0);
  cleanCtx.scale(TITLE_X_SCALE, 1);
  cleanCtx.font = `${fontSize}px "Arial Black", Arial, sans-serif`;
  drawTrackedText(cleanCtx, title, 0, 442, state.tracking);
  cleanCtx.restore();

  const damaged = document.createElement("canvas");
  damaged.width = STAGE.width;
  damaged.height = STAGE.height;
  const ctx = damaged.getContext("2d")!;
  ctx.drawImage(clean, 0, 0);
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

  const distressedSource = document.createElement("canvas");
  distressedSource.width = STAGE.width;
  distressedSource.height = STAGE.height;
  distressedSource.getContext("2d")!.drawImage(damaged, 0, 0);
  const slices = Math.max(0, Math.round(state.slices / 16));
  const sliceRows = [301, 358, 421, 333, 397];
  for (let i = 0; i < slices; i += 1) {
    const y = sliceRows[i % sliceRows.length] + (random() - 0.5) * 5;
    const height = 2 + random() * 8;
    const shift = (random() - 0.5) * state.slices * 0.55;
    ctx.clearRect(titleLeft - 15, y, titleWidth + 30, height);
    ctx.drawImage(distressedSource, 0, y, STAGE.width, height, shift, y, STAGE.width, height);
  }
  return damaged;
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number) {
  let baseline = y;
  text.split("\n").forEach((paragraph) => {
    let line = "";
    Array.from(paragraph).forEach((character) => {
      const next = line + character;
      if (line && ctx.measureText(next).width > maxWidth) {
        ctx.fillText(line, x, baseline);
        line = character;
        baseline += lineHeight;
      } else {
        line = next;
      }
    });
    if (line) ctx.fillText(line, x, baseline);
    baseline += lineHeight;
  });
}

function renderCanvas(
  canvas: HTMLCanvasElement,
  image: HTMLImageElement | null,
  mode: Mode,
  state: StudioState,
  transparentEpisode = false,
) {
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, STAGE.width, STAGE.height);

  if (mode === "episode") {
    if (!transparentEpisode) {
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, STAGE.width, STAGE.height);
    }
    ctx.drawImage(createEpisodeLayer(state), 0, 0);
    return;
  }

  if (mode === "dialogue") {
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, STAGE.width, STAGE.height);
  }

  if (image) {
    const processed = processBackground(image, state);
    ctx.drawImage(processed, BG_FRAME.x, BG_FRAME.y);
    ctx.strokeStyle = mode === "dialogue" ? "rgba(205,205,205,.72)" : "#050505";
    ctx.lineWidth = mode === "dialogue" ? 1.2 : 2;
    ctx.strokeRect(BG_FRAME.x + 0.5, BG_FRAME.y + 0.5, BG_FRAME.width - 1, BG_FRAME.height - 1);
  } else if (mode === "dialogue") {
    ctx.strokeStyle = "rgba(205,205,205,.62)";
    ctx.lineWidth = 1.2;
    ctx.strokeRect(BG_FRAME.x + 0.5, BG_FRAME.y + 0.5, BG_FRAME.width - 1, BG_FRAME.height - 1);
  }

  if (mode === "dialogue") {
    ctx.fillStyle = "rgba(243,243,240,.9)";
    ctx.font = "24px SimSun, 'Songti SC', serif";
    ctx.fillText(state.date, state.dateX, state.dateY);

    const boxX = 150;
    const boxY = state.dialogueY;
    const boxWidth = 980;
    const boxHeight = STAGE.height - boxY;
    ctx.fillStyle = "#000";
    ctx.fillRect(boxX, boxY, boxWidth, boxHeight);
    ctx.strokeStyle = "rgba(205,205,205,.72)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(boxX + 0.5, STAGE.height);
    ctx.lineTo(boxX + 0.5, boxY + 0.5);
    ctx.lineTo(boxX + boxWidth - 0.5, boxY + 0.5);
    ctx.lineTo(boxX + boxWidth - 0.5, STAGE.height);
    ctx.stroke();
    ctx.fillStyle = "#f0f0ed";
    ctx.font = `${state.dialogueSize}px SimSun, 'Songti SC', 'Noto Serif SC', serif`;
    wrapText(ctx, state.dialogue, boxX + 116, boxY + 69, boxWidth - 232, state.dialogueSize * 1.55);

    if (state.showMenu) {
      ctx.fillStyle = "rgba(183,183,183,.56)";
      ctx.font = "17px SimSun, 'Songti SC', serif";
      ctx.textAlign = "center";
      ctx.fillText("返回    日志    快进    自动    保存    快存    快取    设置", 640, Math.min(701, boxY + boxHeight - 15));
      ctx.textAlign = "left";
    }
  }
}

function download(url: string, filename: string) {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
}

function Slider({
  label,
  value,
  min = 0,
  max = 100,
  suffix = "",
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  suffix?: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="setting-slider">
      <span>{label}</span>
      <input type="range" min={min} max={max} value={value} onChange={(event) => onChange(Number(event.target.value))} />
      <output>{value}{suffix}</output>
    </label>
  );
}

export default function Home() {
  const [mode, setMode] = useState<Mode>("episode");
  const [state, setState] = useState<StudioState>(DEFAULT_STATE);
  const [imageData, setImageData] = useState<string | null>(null);
  const [fontReady, setFontReady] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const update = useCallback(<K extends keyof StudioState,>(key: K, value: StudioState[K]) => {
    setState((current) => ({ ...current, [key]: value }));
  }, []);

  const applyPalette = useCallback((palette: PaletteName) => {
    setState((current) => ({ ...current, palette, ...PALETTES[palette].tuning }));
  }, []);

  useEffect(() => {
    document.fonts.load("30px 'Zato Courier'").finally(() => setFontReady(true));
  }, []);

  useEffect(() => {
    const saved = window.localStorage.getItem("signal-archive-v9");
    if (!saved) return;
    try {
      setState({ ...DEFAULT_STATE, ...JSON.parse(saved) });
    } catch {
      window.localStorage.removeItem("signal-archive-v9");
    }
  }, []);

  useEffect(() => {
    if (!imageData) {
      imageRef.current = null;
      return;
    }
    const image = new Image();
    image.onload = () => {
      imageRef.current = image;
      if (canvasRef.current) renderCanvas(canvasRef.current, image, mode, state);
    };
    image.src = imageData;
  }, [imageData]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      if (canvasRef.current) renderCanvas(canvasRef.current, imageRef.current, mode, state);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [mode, state, imageData, fontReady]);

  const loadImageBlob = (blob: Blob) => {
    const reader = new FileReader();
    reader.onload = () => setImageData(String(reader.result));
    reader.readAsDataURL(blob);
  };

  const choosePhoto = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    loadImageBlob(file);
    event.target.value = "";
  };

  const readClipboardImage = async () => {
    if (!navigator.clipboard?.read) {
      window.alert("当前浏览器不支持读取剪贴板图片。");
      return;
    }
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imageType = item.types.find((type) => type.startsWith("image/"));
        if (!imageType) continue;
        loadImageBlob(await item.getType(imageType));
        return;
      }
      window.alert("剪贴板中没有图片。");
    } catch {
      window.alert("无法读取剪贴板图片，请允许浏览器访问剪贴板。");
    }
  };

  const save = () => {
    window.localStorage.setItem("signal-archive-v9", JSON.stringify(state));
  };

  const exportCurrent = () => {
    const canvas = document.createElement("canvas");
    canvas.width = STAGE.width;
    canvas.height = STAGE.height;
    renderCanvas(canvas, imageRef.current, mode, state);
    download(canvas.toDataURL("image/png"), `${mode}-${Date.now()}.png`);
  };

  const exportTransparentEpisode = () => {
    const canvas = document.createElement("canvas");
    canvas.width = STAGE.width;
    canvas.height = STAGE.height;
    renderCanvas(canvas, null, "episode", state, true);
    download(canvas.toDataURL("image/png"), `episode-${state.episode}-${state.title || "untitled"}-transparent.png`);
  };

  const activeMode = MODES.find((item) => item.id === mode)!;

  return (
    <main className="game-shell">
      <section className="game-layout">
        <aside className="mode-menu" aria-label="生成模式">
          {MODES.map((item) => (
            <button key={item.id} className={mode === item.id ? "selected" : ""} onClick={() => setMode(item.id)}>
              <strong>{item.label}</strong>
            </button>
          ))}
        </aside>

        <section className="preview-area">
          <div className={`canvas-frame mode-${mode}`}>
            <canvas ref={canvasRef} width={STAGE.width} height={STAGE.height} aria-label={`${activeMode.label}预览`} />
            {!imageData && mode !== "episode" && (
              <div className="empty-picker">
                <button className="empty-picker-file" onClick={() => fileRef.current?.click()}>选择图片</button>
                <button className="empty-picker-clipboard" aria-label="读取剪贴板图片" title="读取剪贴板图片" onClick={readClipboardImage}>
                  <span className="clipboard-icon" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        </section>

        <aside className="settings-pane">
          {mode === "dialogue" && (
            <>
              <section className="settings-section">
                <h2>背景照片</h2>
                <button className="line-button" onClick={() => fileRef.current?.click()}>{imageData ? "更换照片" : "选择照片"}<span>→</span></button>
                {imageData && <button className="muted-action" onClick={() => setImageData(null)}>移除当前照片</button>}
              </section>
              <section className="settings-section">
                <h2>色彩</h2>
                <div className="palette-list">
                  {(Object.keys(PALETTES) as PaletteName[]).map((key) => (
                    <button key={key} className={state.palette === key ? "selected" : ""} onClick={() => applyPalette(key)}>
                      <span>{PALETTES[key].label}</span>
                      <i>{PALETTES[key].colors.map((color) => <b key={color} style={{ background: color }} />)}</i>
                    </button>
                  ))}
                </div>
              </section>
              <section className="settings-section sliders">
                <h2>处理</h2>
                <Slider label="曝光" value={state.exposure} max={55} onChange={(value) => update("exposure", value)} />
                <Slider label="对比度" value={state.contrast} onChange={(value) => update("contrast", value)} />
                <Slider label="色阶压缩" value={state.threshold} onChange={(value) => update("threshold", value)} />
                <Slider label="网点颗粒" value={state.grain} onChange={(value) => update("grain", value)} />
                <Slider label="边缘压暗" value={state.edge} onChange={(value) => update("edge", value)} />
                <Slider label="失焦" value={state.blur} max={8} suffix=" px" onChange={(value) => update("blur", value)} />
              </section>
              <section className="settings-section sliders">
                <h2>取景</h2>
                <Slider label="缩放" value={state.zoom} min={100} max={180} suffix="%" onChange={(value) => update("zoom", value)} />
                <Slider label="水平位置" value={state.cropX} suffix="%" onChange={(value) => update("cropX", value)} />
                <Slider label="垂直位置" value={state.cropY} suffix="%" onChange={(value) => update("cropY", value)} />
              </section>
            </>
          )}

          {mode === "episode" && (
            <>
              <section className="settings-section">
                <h2>章节</h2>
                <label className="plain-field"><span>Episode 编号</span><input value={state.episode} maxLength={3} onChange={(event) => update("episode", event.target.value)} /></label>
                <label className="plain-field"><span>标题</span><input value={state.title} maxLength={18} onChange={(event) => update("title", event.target.value)} /></label>
              </section>
              <section className="settings-section sliders">
                <h2>字形</h2>
                <Slider label="字号" value={state.titleSize} min={120} max={270} suffix=" px" onChange={(value) => update("titleSize", value)} />
                <Slider label="字距" value={state.tracking} min={-4} max={18} suffix=" px" onChange={(value) => update("tracking", value)} />
                <Slider label="油墨磨损" value={state.distress} onChange={(value) => update("distress", value)} />
                <Slider label="水平错片" value={state.slices} onChange={(value) => update("slices", value)} />
              </section>
            </>
          )}

          {mode === "dialogue" && (
            <>
              <section className="settings-section">
                <h2>日期</h2>
                <label className="plain-field"><span>显示文字</span><input value={state.date} onChange={(event) => update("date", event.target.value)} /></label>
                <Slider label="水平位置" value={state.dateX} min={40} max={300} suffix=" px" onChange={(value) => update("dateX", value)} />
                <Slider label="垂直位置" value={state.dateY} min={30} max={85} suffix=" px" onChange={(value) => update("dateY", value)} />
              </section>
              <section className="settings-section">
                <h2>对话框</h2>
                <label className="plain-field"><span>对话文字</span><textarea rows={4} placeholder="那是一片白，是纯粹的人造白——但那光里没有力量，没有实质可信。那里没有任何能触动我的东西。它就像不存在一样。" value={state.dialogue} onChange={(event) => update("dialogue", event.target.value)} /></label>
                <Slider label="文字大小" value={state.dialogueSize} min={20} max={42} suffix=" px" onChange={(value) => update("dialogueSize", value)} />
                <Slider label="框体位置" value={state.dialogueY} min={500} max={570} suffix=" px" onChange={(value) => update("dialogueY", value)} />
                <label className="simple-check"><input type="checkbox" checked={state.showMenu} onChange={(event) => update("showMenu", event.target.checked)} /><span>显示底部快捷菜单</span></label>
              </section>
            </>
          )}

          <section className="settings-section action-section">
            {mode === "episode" && <button className="line-button no-divider" onClick={exportTransparentEpisode}>导出透明 PNG<span>→</span></button>}
            <button className="line-button" onClick={exportCurrent}>{mode === "episode" ? "导出黑底 PNG" : "导出画面 PNG"}<span>→</span></button>
            <button className="line-button no-divider" onClick={save}>保存参数<span>→</span></button>
          </section>
        </aside>
      </section>

      <input ref={fileRef} className="hidden-input" type="file" accept="image/png,image/jpeg,image/webp" onChange={choosePhoto} />
    </main>
  );
}
