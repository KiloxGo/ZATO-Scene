"use client";

import { ChangeEvent, useCallback, useEffect, useRef, useState } from "react";

type Mode = "background" | "episode" | "dialogue";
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
    label: "紫蓝日间",
    colors: ["#000000", "#080b2b", "#313078", "#736fd0", "#c7c5ff", "#ffffff"],
  },
  coldblue: {
    label: "寒蓝日间",
    colors: ["#000000", "#001435", "#075289", "#39a4d8", "#b9e8ff", "#ffffff"],
  },
  violet: {
    label: "紫色夜间",
    colors: ["#000000", "#10051e", "#38195d", "#7652a8", "#c4a8ef", "#ffffff"],
  },
  mono: {
    label: "黑白记录",
    colors: ["#000000", "#121212", "#3a3a3a", "#7d7d7d", "#c9c9c9", "#ffffff"],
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
  date: "二月 二十八日",
  dateX: 150,
  dateY: 55,
  dialogue: "研究表明人类对时间的感知会随着年龄增长越来越快",
  dialogueSize: 30,
  dialogueY: 520,
  showMenu: true,
};

const MODES: { id: Mode; label: string; note: string }[] = [
  { id: "background", label: "背景处理", note: "BG CONVERTER" },
  { id: "episode", label: "章节标题", note: "EPISODE LOGO" },
  { id: "dialogue", label: "对话画面", note: "DIALOGUE FRAME" },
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
  const exposure = state.exposure / 250;
  const contrast = 1 + state.contrast / 42;
  const steps = Math.max(3, Math.round(8 - state.threshold / 18));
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
      const fineNoise = (random() - 0.5) * grainStrength * 0.42;
      const ordered = ((((x * 3 + y * 5) & 7) / 7) - 0.5) * grainStrength * 0.13;
      let value = light[i] / 255;
      value = (value - 0.5) * contrast + 0.5 + exposure;
      value -= gradient * edgeStrength * 0.62;
      value += fineNoise + ordered;
      value = Math.max(0, Math.min(1, value));
      value = Math.round(value * (steps - 1)) / (steps - 1);

      const saltChance = grainStrength * 0.075;
      const dice = random();
      if (dice < saltChance * 0.42) value = 0;
      else if (dice > 1 - saltChance) value = Math.min(1, value + 0.34);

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
  let line = "";
  let baseline = y;
  Array.from(text).forEach((character) => {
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
    ctx.fillStyle = "rgba(200,200,200,.43)";
    ctx.font = "20px SimSun, 'Songti SC', serif";
    ctx.textAlign = "center";
    ctx.fillText("选择照片后，处理结果会出现在这里", 640, 302);
    ctx.textAlign = "left";
  }

  if (mode === "dialogue") {
    ctx.fillStyle = "rgba(243,243,240,.9)";
    ctx.font = "24px SimSun, 'Songti SC', serif";
    ctx.fillText(state.date, state.dateX, state.dateY);

    const boxX = 150;
    const boxY = state.dialogueY;
    const boxWidth = 980;
    const boxHeight = Math.min(190, 710 - boxY);
    ctx.fillStyle = "#000";
    ctx.fillRect(boxX, boxY, boxWidth, boxHeight);
    ctx.strokeStyle = "rgba(205,205,205,.72)";
    ctx.lineWidth = 1.2;
    ctx.strokeRect(boxX + 0.5, boxY + 0.5, boxWidth - 1, boxHeight - 1);
    ctx.fillStyle = "#f0f0ed";
    ctx.font = `${state.dialogueSize}px SimSun, 'Songti SC', 'Noto Serif SC', serif`;
    wrapText(ctx, state.dialogue, boxX + 80, boxY + 66, boxWidth - 160, state.dialogueSize * 1.55);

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
  const [mode, setMode] = useState<Mode>("background");
  const [state, setState] = useState<StudioState>(DEFAULT_STATE);
  const [imageData, setImageData] = useState<string | null>(null);
  const [status, setStatus] = useState("等待照片");
  const [fontReady, setFontReady] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const update = useCallback(<K extends keyof StudioState,>(key: K, value: StudioState[K]) => {
    setState((current) => ({ ...current, [key]: value }));
  }, []);

  useEffect(() => {
    document.fonts.load("30px 'Zato Courier'").finally(() => setFontReady(true));
  }, []);

  useEffect(() => {
    const saved = window.localStorage.getItem("signal-archive-v3");
    if (!saved) return;
    try {
      setState({ ...DEFAULT_STATE, ...JSON.parse(saved) });
      setStatus("已恢复上次参数");
    } catch {
      window.localStorage.removeItem("signal-archive-v3");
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
      setStatus("照片已载入 / 本地处理");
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

  const choosePhoto = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setImageData(String(reader.result));
    reader.readAsDataURL(file);
    event.target.value = "";
  };

  const save = () => {
    window.localStorage.setItem("signal-archive-v3", JSON.stringify(state));
    setStatus("参数已保存在本机");
  };

  const exportCurrent = () => {
    const canvas = document.createElement("canvas");
    canvas.width = STAGE.width;
    canvas.height = STAGE.height;
    renderCanvas(canvas, imageRef.current, mode, state);
    download(canvas.toDataURL("image/png"), `${mode}-${Date.now()}.png`);
    setStatus("PNG 已导出");
  };

  const exportTransparentEpisode = () => {
    const canvas = document.createElement("canvas");
    canvas.width = STAGE.width;
    canvas.height = STAGE.height;
    renderCanvas(canvas, null, "episode", state, true);
    download(canvas.toDataURL("image/png"), `episode-${state.episode}-${state.title || "untitled"}-transparent.png`);
    setStatus("透明标题 PNG 已导出");
  };

  const activeMode = MODES.find((item) => item.id === mode)!;

  return (
    <main className="game-shell">
      <header className="game-header">
        <div>
          <h1>信号档案</h1>
          <p>图像与界面生成工具</p>
        </div>
        <div className="header-actions">
          <span className="status-line">{status}</span>
          <button onClick={save}>保存参数</button>
          <button className="bright" onClick={exportCurrent}>导出 PNG</button>
        </div>
      </header>

      <section className="game-layout">
        <aside className="mode-menu" aria-label="生成模式">
          <span className="menu-kicker">模式</span>
          {MODES.map((item) => (
            <button key={item.id} className={mode === item.id ? "selected" : ""} onClick={() => setMode(item.id)}>
              <strong>{item.label}</strong>
              <small>{item.note}</small>
            </button>
          ))}
          <div className="menu-foot">
            <p>所有照片只在浏览器中处理。</p>
            <p>输出尺寸 1280 × 720</p>
          </div>
        </aside>

        <section className="preview-area">
          <div className="preview-heading">
            <div><span>{activeMode.note}</span><strong>{activeMode.label}</strong></div>
            <span>{mode === "background" ? "透明背景层 / 980 × 406" : "完整画面 / 1280 × 720"}</span>
          </div>
          <div className={`canvas-frame mode-${mode}`}>
            <canvas ref={canvasRef} width={STAGE.width} height={STAGE.height} aria-label={`${activeMode.label}预览`} />
            {!imageData && mode !== "episode" && (
              <button className="empty-signal" onClick={() => fileRef.current?.click()}>
                <strong>选择一张实景照片</strong>
                <span>PNG / JPG / WEBP</span>
              </button>
            )}
          </div>
          <div className="preview-foot"><span>实时预览</span><span>DEVICE LOCAL</span></div>
        </section>

        <aside className="settings-pane">
          {mode === "background" && (
            <>
              <section className="settings-section">
                <h2>照片</h2>
                <button className="line-button" onClick={() => fileRef.current?.click()}>{imageData ? "更换照片" : "选择照片"}<span>→</span></button>
                {imageData && <button className="muted-action" onClick={() => setImageData(null)}>移除当前照片</button>}
              </section>
              <section className="settings-section">
                <h2>色彩</h2>
                <div className="palette-list">
                  {(Object.keys(PALETTES) as PaletteName[]).map((key) => (
                    <button key={key} className={state.palette === key ? "selected" : ""} onClick={() => update("palette", key)}>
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
                <h2>字形破坏</h2>
                <Slider label="字号" value={state.titleSize} min={120} max={270} suffix=" px" onChange={(value) => update("titleSize", value)} />
                <Slider label="字距" value={state.tracking} min={-4} max={18} suffix=" px" onChange={(value) => update("tracking", value)} />
                <Slider label="油墨磨损" value={state.distress} onChange={(value) => update("distress", value)} />
                <Slider label="水平错片" value={state.slices} onChange={(value) => update("slices", value)} />
              </section>
              <section className="settings-section">
                <button className="line-button" onClick={exportTransparentEpisode}>导出透明标题层<span>→</span></button>
                <p className="setting-note">顶部按钮导出黑底完整画面；这里导出透明 PNG。</p>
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
                <label className="plain-field"><span>对话文字</span><textarea rows={4} value={state.dialogue} onChange={(event) => update("dialogue", event.target.value)} /></label>
                <Slider label="文字大小" value={state.dialogueSize} min={20} max={42} suffix=" px" onChange={(value) => update("dialogueSize", value)} />
                <Slider label="框体位置" value={state.dialogueY} min={500} max={570} suffix=" px" onChange={(value) => update("dialogueY", value)} />
                <label className="simple-check"><input type="checkbox" checked={state.showMenu} onChange={(event) => update("showMenu", event.target.checked)} /><span>显示底部快捷菜单</span></label>
              </section>
              <section className="settings-section">
                <button className="line-button" onClick={() => fileRef.current?.click()}>{imageData ? "更换背景照片" : "选择背景照片"}<span>→</span></button>
                <p className="setting-note">对话模式沿用背景模式中的处理参数。</p>
              </section>
            </>
          )}
        </aside>
      </section>

      <input ref={fileRef} className="hidden-input" type="file" accept="image/png,image/jpeg,image/webp" onChange={choosePhoto} />
    </main>
  );
}
