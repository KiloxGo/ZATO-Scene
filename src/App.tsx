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
const STORAGE_KEY = "signal-archive-v10";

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
    colors: ["#000000", "#1b3244", "#2c4251", "#2c42ac", "#2c9dac", "#56c6d5", "#b1c6d5", "#dfecff", "#ffffff"],
    tuning: { exposure: 27, contrast: 72, threshold: 58, grain: 82, edge: 60, blur: 0 },
  },
  violet: {
    label: "深紫",
    colors: ["#000000", "#090712", "#211d32", "#38334d", "#403790", "#70688d", "#a49db7", "#d4cce4"],
    tuning: { exposure: 7, contrast: 86, threshold: 72, grain: 75, edge: 65, blur: 0 },
  },
  lavender: {
    label: "淡紫",
    colors: ["#000000", "#24182d", "#40304a", "#927da5", "#c2aed0", "#d9c2e6", "#e5d4ee", "#f5e6ff", "#fffaff"],
    tuning: { exposure: 40, contrast: 56, threshold: 45, grain: 88, edge: 40, blur: 0 },
  },
  amber: {
    label: "棕金",
    colors: ["#000000", "#281800", "#3a2a12", "#4c2e1c", "#785f37", "#97875f", "#af8b52", "#e3d4bb", "#fff8ea"],
    tuning: { exposure: 18, contrast: 76, threshold: 57, grain: 72, edge: 60, blur: 0 },
  },
  sepia: {
    label: "暖褐",
    colors: ["#000000", "#140b05", "#534430", "#8b6a48", "#ae6b30", "#ca884d", "#cabba8", "#e7d8c4", "#fff8ea"],
    tuning: { exposure: 21, contrast: 66, threshold: 52, grain: 70, edge: 50, blur: 0 },
  },
  amberBlur: {
    label: "暖金",
    colors: ["#000000", "#0b0502", "#4c2e1c", "#7d3f24", "#af2e1c", "#e3c5b3", "#fff7f2"],
    tuning: { exposure: 24, contrast: 68, threshold: 47, grain: 36, edge: 24, blur: 5 },
  },
  olive: {
    label: "黄绿",
    colors: ["#000000", "#191c10", "#4e5330", "#74794a", "#a9ae30", "#c5ca4d", "#c5caa8", "#e2e7c4"],
    tuning: { exposure: 14, contrast: 84, threshold: 67, grain: 78, edge: 64, blur: 0 },
  },
  corridor: {
    label: "冷绿",
    colors: ["#000000", "#15250e", "#192518", "#2b3023", "#3b4536", "#7e8978", "#b5b9ac", "#c5cfc0", "#f2f2f2"],
    tuning: { exposure: 13, contrast: 88, threshold: 70, grain: 66, edge: 69, blur: 0 },
  },
  cyan: {
    label: "青蓝",
    colors: ["#000000", "#102628", "#2e4545", "#455d5d", "#6b8888", "#bad1d1", "#d1e8e8", "#f2ffff"],
    tuning: { exposure: 12, contrast: 84, threshold: 66, grain: 74, edge: 70, blur: 0 },
  },
  pink: {
    label: "粉紫",
    colors: ["#000000", "#130115", "#2c192f", "#4d2e3a", "#754159", "#b46da7", "#e5d0e8", "#ffe9f1"],
    tuning: { exposure: 16, contrast: 80, threshold: 62, grain: 78, edge: 58, blur: 0 },
  },
  iceRose: {
    label: "玫红",
    colors: ["#000000", "#1e1518", "#4a3032", "#9b6670", "#e39aa4", "#e6c2c5", "#eed4d5", "#ffe6e9", "#fff8fa"],
    tuning: { exposure: 38, contrast: 60, threshold: 49, grain: 86, edge: 40, blur: 0 },
  },
  alert: {
    label: "红色",
    colors: ["#000000", "#2a0303", "#7d0907", "#d51409", "#e62419", "#f7393b", "#ffcdc8", "#ffe4e1", "#ffffff"],
    tuning: { exposure: 6, contrast: 96, threshold: 80, grain: 58, edge: 78, blur: 0 },
  },
  sunset: {
    label: "橙红",
    colors: ["#000000", "#2a2024", "#49373b", "#6f2630", "#a63718", "#c1423e", "#d9493c", "#eaa866", "#fff0c8"],
    tuning: { exposure: 12, contrast: 82, threshold: 61, grain: 55, edge: 56, blur: 0 },
  },
  skygray: {
    label: "灰白",
    colors: ["#000000", "#101010", "#1f1f1f", "#56565b", "#8c8d93", "#c9c9c9", "#e0e0e0", "#ffffff"],
    tuning: { exposure: 28, contrast: 62, threshold: 54, grain: 72, edge: 46, blur: 0 },
  },
  mono: {
    label: "黑白",
    colors: ["#000000", "#101010", "#1f1f1f", "#484848", "#747474", "#a8a8a8", "#d4d4d4", "#ededed", "#ffffff"],
    tuning: { exposure: 19, contrast: 90, threshold: 74, grain: 75, edge: 73, blur: 0 },
  },
  pulse: {
    label: "白色",
    colors: ["#000000", "#030303", "#121212", "#4a4a4a", "#9d9d9d", "#ededed", "#ffffff"],
    tuning: { exposure: 41, contrast: 100, threshold: 92, grain: 80, edge: 88, blur: 0 },
  },
} as const;

const DEFAULT_STATE: StudioState = {
  palette: "ultraviolet",
  exposure: 16,
  contrast: 78,
  threshold: 62,
  grain: 72,
  edge: 58,
  blur: 0,
  zoom: 100,
  cropX: 50,
  cropY: 50,
  episode: "2",
  title: "MARINA",
  titleSize: 230,
  tracking: 0,
  distress: 20,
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
      const neighborhood = (left + right + top + bottom) * 0.25;
      const sourceDetail = Math.max(-0.12, Math.min(0.12, (light[i] - neighborhood) / 255));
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
      const randomGrain = (random() - 0.5) * grainStrength * 0.3 * grainEnvelope;
      const orderedGrain = ((((x * 3 + y * 5) & 7) / 7) - 0.5) * grainStrength * 0.09 * grainEnvelope;
      const photographicDetail = sourceDetail * grainStrength * 0.72;
      value = banded + (value - banded) * 0.22 + randomGrain + orderedGrain + photographicDetail;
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
const TITLE_FONT = '"Zato Display", "Arial Black", Arial, sans-serif';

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
  cleanCtx.font = `${fontSize}px ${TITLE_FONT}`;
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
  cleanCtx.font = `${fontSize}px ${TITLE_FONT}`;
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
      ctx.font = "17px SimSun, 'Songti SC', serif";
      ctx.textAlign = "center";
      const menuItems = ["返回", "日志", "快进", "自动", "保存", "快存", "快取", "设置"];
      const menuGap = 52;
      const menuY = STAGE.height - 2;
      menuItems.forEach((item, index) => {
        ctx.fillStyle = index === 0 ? "rgba(112,112,112,.72)" : "rgba(224,224,220,.9)";
        ctx.fillText(item, STAGE.width / 2 + (index - (menuItems.length - 1) / 2) * menuGap, menuY);
      });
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

function loadStoredState(): StudioState {
  const saved = window.localStorage.getItem(STORAGE_KEY);
  if (!saved) return DEFAULT_STATE;
  try {
    return { ...DEFAULT_STATE, ...JSON.parse(saved) };
  } catch {
    window.localStorage.removeItem(STORAGE_KEY);
    return DEFAULT_STATE;
  }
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

export default function App() {
  const [mode, setMode] = useState<Mode>("episode");
  const [state, setState] = useState<StudioState>(loadStoredState);
  const [imageData, setImageData] = useState<string | null>(null);
  const [imageRevision, setImageRevision] = useState(0);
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
    Promise.all([
      document.fonts.load("30px 'Zato Courier'"),
      document.fonts.load("230px 'Zato Display'"),
    ]).finally(() => setFontReady(true));
  }, []);

  useEffect(() => {
    if (!imageData) {
      imageRef.current = null;
      return;
    }
    let cancelled = false;
    const image = new Image();
    image.onload = () => {
      if (cancelled) return;
      imageRef.current = image;
      setImageRevision((revision) => revision + 1);
    };
    image.src = imageData;
    return () => {
      cancelled = true;
    };
  }, [imageData]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      if (canvasRef.current) renderCanvas(canvasRef.current, imageRef.current, mode, state);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [mode, state, imageData, imageRevision, fontReady]);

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
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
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

      <img
        className="site-corner-logo"
        src="/brand/zato-game-scene-generator.png"
        alt="Z.A.T.O. Game Scene Generator"
      />
      <input ref={fileRef} className="hidden-input" type="file" accept="image/png,image/jpeg,image/webp" onChange={choosePhoto} />
    </main>
  );
}
