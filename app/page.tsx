"use client";

import {
  ChangeEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

type Tab = "scene" | "background" | "title" | "date" | "dialogue" | "export";
type LayoutMode = "archive" | "fullscreen";
type PresetName = keyof typeof PRESETS;

type StudioState = {
  layout: LayoutMode;
  preset: PresetName;
  blur: number;
  levels: number;
  edge: number;
  grain: number;
  bloom: number;
  snow: number;
  showTitle: boolean;
  episode: string;
  title: string;
  titleX: number;
  titleY: number;
  distress: number;
  slice: number;
  showDate: boolean;
  date: string;
  dateMeta: string;
  dateX: number;
  dateY: number;
  showDialogue: boolean;
  speaker: string;
  dialogue: string;
  dialogueY: number;
  dialogueSize: number;
  boxOpacity: number;
  showQuickMenu: boolean;
};

const PRESETS = {
  polar: {
    name: "冬日蓝白",
    code: "POLAR-01",
    palette: ["#05060b", "#17233a", "#355982", "#6d9bc2", "#b7d8ea", "#f4f6f3"],
  },
  violet: {
    name: "紫色极夜",
    code: "NIGHT-13",
    palette: ["#030207", "#171126", "#403761", "#766e9e", "#bdb0dc", "#f4e9ff"],
  },
  amber: {
    name: "棕金室内",
    code: "ROOM-07",
    palette: ["#030201", "#211006", "#573118", "#956333", "#d0a066", "#f5dfad"],
  },
  green: {
    name: "陈旧绿",
    code: "HALL-04",
    palette: ["#020402", "#10190d", "#31452a", "#637759", "#a3b190", "#e9efd5"],
  },
  red: {
    name: "红色警报",
    code: "ALERT-09",
    palette: ["#040101", "#230605", "#641910", "#aa392e", "#e58c82", "#ffe8e3"],
  },
  mono: {
    name: "黑白记录",
    code: "RECORD-00",
    palette: ["#000000", "#151515", "#3b3b3b", "#747474", "#b9b9b9", "#f2f2f2"],
  },
} as const;

const DEFAULT_STATE: StudioState = {
  layout: "archive",
  preset: "violet",
  blur: 1,
  levels: 6,
  edge: 42,
  grain: 48,
  bloom: 32,
  snow: 26,
  showTitle: true,
  episode: "01",
  title: "AFTERIMAGE",
  titleX: 50,
  titleY: 27,
  distress: 46,
  slice: 28,
  showDate: true,
  date: "DECEMBER 24",
  dateMeta: "19:43 / NORTHERN DISTRICT",
  dateX: 12,
  dateY: 13,
  showDialogue: true,
  speaker: "观察记录",
  dialogue: "这张照片里的光很安静。它大概已经在这里等了很久。",
  dialogueY: 72,
  dialogueSize: 27,
  boxOpacity: 86,
  showQuickMenu: true,
};

const TABS: { id: Tab; label: string; index: string }[] = [
  { id: "scene", label: "场景", index: "01" },
  { id: "background", label: "背景", index: "02" },
  { id: "title", label: "标题", index: "03" },
  { id: "date", label: "日期", index: "04" },
  { id: "dialogue", label: "对话", index: "05" },
  { id: "export", label: "导出", index: "06" },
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

function hexToRgb(hex: string) {
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ];
}

function paletteColor(palette: readonly string[], amount: number) {
  const position = Math.max(0, Math.min(0.9999, amount)) * (palette.length - 1);
  const index = Math.floor(position);
  const mix = position - index;
  const a = hexToRgb(palette[index]);
  const b = hexToRgb(palette[Math.min(index + 1, palette.length - 1)]);
  return [
    Math.round(a[0] + (b[0] - a[0]) * mix),
    Math.round(a[1] + (b[1] - a[1]) * mix),
    Math.round(a[2] + (b[2] - a[2]) * mix),
  ];
}

function drawProceduralTown(ctx: CanvasRenderingContext2D, width: number, height: number) {
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, "#11152b");
  sky.addColorStop(0.58, "#655e82");
  sky.addColorStop(1, "#d5c9df");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = "#d8dbe1";
  ctx.beginPath();
  ctx.moveTo(0, height * 0.74);
  ctx.quadraticCurveTo(width * 0.36, height * 0.62, width, height * 0.72);
  ctx.lineTo(width, height);
  ctx.lineTo(0, height);
  ctx.closePath();
  ctx.fill();

  const buildings = [
    [0.02, 0.29, 0.2, 0.48],
    [0.24, 0.4, 0.15, 0.34],
    [0.65, 0.36, 0.16, 0.4],
    [0.81, 0.23, 0.17, 0.53],
  ];
  buildings.forEach(([x, y, w, h], buildingIndex) => {
    ctx.fillStyle = buildingIndex % 2 ? "#2d2c3b" : "#343747";
    ctx.fillRect(x * width, y * height, w * width, h * height);
    ctx.fillStyle = "#c7c0bb";
    for (let row = 0; row < 4; row += 1) {
      for (let col = 0; col < 3; col += 1) {
        if ((row + col + buildingIndex) % 3 === 0) ctx.fillStyle = "#f2d6aa";
        else ctx.fillStyle = "#151621";
        ctx.fillRect(
          (x + 0.025 + col * (w / 3.3)) * width,
          (y + 0.055 + row * (h / 5)) * height,
          w * width * 0.14,
          h * height * 0.095,
        );
      }
    }
  });

  ctx.strokeStyle = "#171722";
  ctx.lineWidth = Math.max(1, width / 500);
  for (let i = 0; i < 4; i += 1) {
    ctx.beginPath();
    ctx.moveTo(0, height * (0.17 + i * 0.025));
    ctx.quadraticCurveTo(width * 0.48, height * (0.31 + i * 0.01), width, height * (0.12 + i * 0.02));
    ctx.stroke();
  }

  for (let i = 0; i < 5; i += 1) {
    const x = width * (0.43 + i * 0.095);
    const y = height * (0.53 + Math.abs(i - 2) * 0.025);
    ctx.strokeStyle = "#292735";
    ctx.lineWidth = Math.max(2, width / 320);
    ctx.beginPath();
    ctx.moveTo(x, height * 0.79);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.fillStyle = "#f5e8e6";
    ctx.shadowColor = "#ffffff";
    ctx.shadowBlur = width / 40;
    ctx.beginPath();
    ctx.arc(x, y, width / 95, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  }
}

function drawCover(ctx: CanvasRenderingContext2D, image: HTMLImageElement, width: number, height: number) {
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const drawWidth = image.naturalWidth * scale;
  const drawHeight = image.naturalHeight * scale;
  ctx.drawImage(image, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
}

function createProcessedBackground(
  image: HTMLImageElement | null,
  width: number,
  height: number,
  state: StudioState,
) {
  const source = document.createElement("canvas");
  source.width = width;
  source.height = height;
  const sourceCtx = source.getContext("2d", { willReadFrequently: true })!;
  if (image) drawCover(sourceCtx, image, width, height);
  else drawProceduralTown(sourceCtx, width, height);

  const softened = document.createElement("canvas");
  softened.width = width;
  softened.height = height;
  const softenedCtx = softened.getContext("2d", { willReadFrequently: true })!;
  softenedCtx.filter = state.blur ? `blur(${state.blur * 0.75}px)` : "none";
  softenedCtx.drawImage(source, -2, -2, width + 4, height + 4);

  const imageData = softenedCtx.getImageData(0, 0, width, height);
  const data = imageData.data;
  const luminance = new Float32Array(width * height);
  for (let pixel = 0; pixel < luminance.length; pixel += 1) {
    const offset = pixel * 4;
    luminance[pixel] = data[offset] * 0.2126 + data[offset + 1] * 0.7152 + data[offset + 2] * 0.0722;
  }

  const random = seeded(2208);
  const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const palette = PRESETS[state.preset].palette;
  const steps = Math.max(2, state.levels - 1);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const pixel = y * width + x;
      const offset = pixel * 4;
      const left = luminance[y * width + Math.max(0, x - 1)];
      const right = luminance[y * width + Math.min(width - 1, x + 1)];
      const top = luminance[Math.max(0, y - 1) * width + x];
      const bottom = luminance[Math.min(height - 1, y + 1) * width + x];
      const edge = Math.min(1, (Math.abs(left - right) + Math.abs(top - bottom)) / 130);
      const ordered = (bayer[(y % 4) * 4 + (x % 4)] / 15 - 0.5) * state.grain * 0.42;
      const noise = (random() - 0.5) * state.grain * 0.72;
      let value = (luminance[pixel] + ordered + noise) / 255;
      value = Math.max(0, Math.min(1, (value - 0.5) * 1.12 + 0.5));
      value = Math.round(value * steps) / steps;
      value = Math.max(0, value - edge * (state.edge / 100) * 0.55);
      const [r, g, b] = paletteColor(palette, value);
      data[offset] = r;
      data[offset + 1] = g;
      data[offset + 2] = b;
      data[offset + 3] = 255;
    }
  }
  softenedCtx.putImageData(imageData, 0, 0);
  return softened;
}

function drawTitleLayer(ctx: CanvasRenderingContext2D, state: StudioState) {
  if (!state.showTitle) return;
  const layer = document.createElement("canvas");
  layer.width = 860;
  layer.height = 210;
  const lctx = layer.getContext("2d")!;
  lctx.fillStyle = "#f5f4ee";
  lctx.textAlign = "center";
  lctx.font = "20px ui-monospace, Consolas, monospace";
  lctx.fillText(`[ EPISODE ${state.episode || "00"} ]`, 430, 34);
  lctx.font = "900 92px Impact, Arial Black, sans-serif";
  lctx.letterSpacing = "4px";
  lctx.fillText((state.title || "UNTITLED").toUpperCase(), 430, 132);

  lctx.globalCompositeOperation = "destination-out";
  const random = seeded(731 + state.distress * 17);
  const scratches = Math.round(state.distress * 3.2);
  for (let i = 0; i < scratches; i += 1) {
    const w = 1 + random() * 18;
    const h = 1 + random() * 4;
    lctx.fillRect(120 + random() * 620, 48 + random() * 96, w, h);
  }
  lctx.globalCompositeOperation = "source-over";

  const x = (state.titleX / 100) * 1280;
  const y = (state.titleY / 100) * 720;
  const sliceShift = (state.slice / 100) * 18;
  ctx.save();
  ctx.translate(x - layer.width / 2, y - layer.height / 2);
  ctx.drawImage(layer, 0, 0);
  if (state.slice > 0) {
    ctx.drawImage(layer, 0, 94, layer.width, 4, sliceShift, 94, layer.width, 4);
    ctx.drawImage(layer, 0, 121, layer.width, 3, -sliceShift * 0.7, 121, layer.width, 3);
  }
  ctx.restore();
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number) {
  const characters = Array.from(text);
  let line = "";
  let currentY = y;
  characters.forEach((character) => {
    const test = line + character;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, currentY);
      line = character;
      currentY += lineHeight;
    } else line = test;
  });
  if (line) ctx.fillText(line, x, currentY);
}

function renderStage(canvas: HTMLCanvasElement, image: HTMLImageElement | null, state: StudioState) {
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, 1280, 720);
  ctx.fillStyle = "#020203";
  ctx.fillRect(0, 0, 1280, 720);

  const frame = state.layout === "archive"
    ? { x: 150, y: 91, width: 980, height: 406 }
    : { x: 0, y: 0, width: 1280, height: 720 };
  const processed = createProcessedBackground(image, frame.width, frame.height, state);
  ctx.drawImage(processed, frame.x, frame.y);

  if (state.bloom > 0) {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.globalAlpha = state.bloom / 260;
    ctx.filter = `blur(${4 + state.bloom / 7}px)`;
    ctx.drawImage(processed, frame.x, frame.y);
    ctx.restore();
  }

  if (state.snow > 0) {
    const random = seeded(991);
    const count = Math.round(state.snow * 2.2);
    ctx.fillStyle = "rgba(255,255,255,.82)";
    for (let i = 0; i < count; i += 1) {
      const x = frame.x + random() * frame.width;
      const y = frame.y + random() * frame.height;
      const radius = 0.6 + random() * (state.snow / 22 + 1.1);
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (state.layout === "archive") {
    ctx.strokeStyle = "rgba(222,222,222,.8)";
    ctx.lineWidth = 1.4;
    ctx.strokeRect(frame.x + 0.5, frame.y + 0.5, frame.width - 1, frame.height - 1);
  }

  if (state.showDate) {
    const x = (state.dateX / 100) * 1280;
    const y = (state.dateY / 100) * 720;
    ctx.fillStyle = "rgba(245,245,241,.92)";
    ctx.font = "18px ui-monospace, Consolas, monospace";
    ctx.letterSpacing = "2px";
    ctx.fillText(state.date, x, y);
    ctx.fillStyle = "rgba(210,210,207,.58)";
    ctx.font = "11px ui-monospace, Consolas, monospace";
    ctx.letterSpacing = "1px";
    ctx.fillText(state.dateMeta, x, y + 20);
  }

  drawTitleLayer(ctx, state);

  if (state.showDialogue) {
    const boxX = state.layout === "archive" ? 150 : 70;
    const boxWidth = state.layout === "archive" ? 980 : 1140;
    const boxY = (state.dialogueY / 100) * 720;
    const boxHeight = Math.min(190, 710 - boxY);
    ctx.fillStyle = `rgba(2,2,3,${state.boxOpacity / 100})`;
    ctx.fillRect(boxX, boxY, boxWidth, boxHeight);
    ctx.strokeStyle = "rgba(205,205,205,.75)";
    ctx.lineWidth = 1.2;
    ctx.strokeRect(boxX + 0.5, boxY + 0.5, boxWidth - 1, boxHeight - 1);
    const textX = boxX + 80;
    ctx.fillStyle = "rgba(177,177,177,.85)";
    ctx.font = "15px ui-monospace, Consolas, monospace";
    ctx.letterSpacing = "1px";
    ctx.fillText(state.speaker || "旁白", textX, boxY + 33);
    ctx.fillStyle = "#f1f0eb";
    ctx.font = `${state.dialogueSize}px Georgia, 'Noto Serif SC', serif`;
    ctx.letterSpacing = "0px";
    wrapText(ctx, state.dialogue, textX, boxY + 72, boxWidth - 160, state.dialogueSize * 1.55);

    if (state.showQuickMenu) {
      const menu = "返回    日志    快进    自动    保存    读取    设置";
      ctx.fillStyle = "rgba(180,180,180,.55)";
      ctx.font = "13px Georgia, 'Noto Serif SC', serif";
      ctx.textAlign = "center";
      ctx.fillText(menu, boxX + boxWidth / 2, Math.min(704, boxY + boxHeight - 15));
      ctx.textAlign = "left";
    }
  }
}

function downloadUrl(url: string, filename: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function RangeControl({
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
    <label className="range-control">
      <span className="control-head"><span>{label}</span><output>{value}{suffix}</output></span>
      <input type="range" min={min} max={max} value={value} onChange={(event) => onChange(Number(event.target.value))} />
    </label>
  );
}

export default function Home() {
  const [activeTab, setActiveTab] = useState<Tab>("scene");
  const [state, setState] = useState<StudioState>(DEFAULT_STATE);
  const [imageData, setImageData] = useState<string | null>(null);
  const [toast, setToast] = useState("等待输入信号");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const projectInputRef = useRef<HTMLInputElement>(null);

  const update = useCallback(<K extends keyof StudioState,>(key: K, value: StudioState[K]) => {
    setState((current) => ({ ...current, [key]: value }));
  }, []);

  useEffect(() => {
    const saved = window.localStorage.getItem("signal-archive-studio");
    if (saved) {
      try {
        setState({ ...DEFAULT_STATE, ...JSON.parse(saved) });
        setToast("已恢复上次参数");
      } catch {
        window.localStorage.removeItem("signal-archive-studio");
      }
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
      setToast("照片已进入档案");
      if (canvasRef.current) renderStage(canvasRef.current, image, state);
    };
    image.src = imageData;
  }, [imageData]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      if (canvasRef.current) renderStage(canvasRef.current, imageRef.current, state);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [state, imageData]);

  const saveParameters = useCallback(() => {
    window.localStorage.setItem("signal-archive-studio", JSON.stringify(state));
    setToast("参数已保存在本机");
  }, [state]);

  const exportPng = useCallback(() => {
    if (!canvasRef.current) return;
    downloadUrl(canvasRef.current.toDataURL("image/png"), `signal-archive-${Date.now()}.png`);
    setToast("画面已导出");
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      if (event.key.toLowerCase() === "s") {
        event.preventDefault();
        saveParameters();
      }
      if (event.key.toLowerCase() === "e") {
        event.preventDefault();
        exportPng();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [exportPng, saveParameters]);

  const onImage = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setImageData(String(reader.result));
    reader.readAsDataURL(file);
    event.target.value = "";
  };

  const exportProject = () => {
    const payload = JSON.stringify({ version: 1, state, imageData }, null, 2);
    const blob = new Blob([payload], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    downloadUrl(url, `signal-archive-project-${Date.now()}.json`);
    URL.revokeObjectURL(url);
    setToast("工程文件已保存");
  };

  const importProject = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const project = JSON.parse(String(reader.result));
        setState({ ...DEFAULT_STATE, ...project.state });
        setImageData(project.imageData ?? null);
        setToast("工程已重新载入");
      } catch {
        setToast("无法读取这个工程文件");
      }
    };
    reader.readAsText(file);
    event.target.value = "";
  };

  const exportTransparentTitle = () => {
    const canvas = document.createElement("canvas");
    canvas.width = 1280;
    canvas.height = 720;
    drawTitleLayer(canvas.getContext("2d")!, { ...state, showTitle: true });
    downloadUrl(canvas.toDataURL("image/png"), `episode-${state.episode || "00"}-${state.title || "untitled"}.png`);
    setToast("透明标题已导出");
  };

  const activeLabel = TABS.find((tab) => tab.id === activeTab)?.label ?? "场景";

  return (
    <main className="studio-shell">
      <header className="topbar">
        <div className="wordmark" aria-label="Signal Archive Studio">
          <span className="wordmark-mark">S.A.</span>
          <span className="wordmark-copy">SIGNAL ARCHIVE<br /><small>VISUAL SCENE LABORATORY</small></span>
        </div>
        <div className="top-actions">
          <span className="status"><i />{toast}</span>
          <button className="quiet-button" onClick={saveParameters}>保存参数 <kbd>Ctrl S</kbd></button>
          <button className="primary-button" onClick={exportPng}>导出画面 <kbd>Ctrl E</kbd></button>
        </div>
      </header>

      <section className="workspace">
        <aside className="sidebar" aria-label="编辑工具">
          <div className="section-label">EDIT CHANNEL</div>
          <nav>
            {TABS.map((tab) => (
              <button key={tab.id} className={activeTab === tab.id ? "active" : ""} onClick={() => setActiveTab(tab.id)}>
                <span>{tab.index}</span>{tab.label}
              </button>
            ))}
          </nav>
          <div className="sidebar-foot">
            <span>LOCAL PROCESSING</span>
            <strong>1280 × 720</strong>
            <small>图片不会上传到服务器</small>
          </div>
        </aside>

        <section className="stage-column">
          <div className="stage-head">
            <div><span>LIVE COMPOSITE</span><strong>{PRESETS[state.preset].code}</strong></div>
            <div className="stage-readout"><span>FRAME</span><strong>{state.layout === "archive" ? "980 × 406" : "1280 × 720"}</strong></div>
          </div>
          <div className="canvas-wrap">
            <canvas ref={canvasRef} width={1280} height={720} aria-label="视觉小说场景实时预览" />
            {!imageData && (
              <button className="upload-nudge" onClick={() => imageInputRef.current?.click()}>
                <span>＋</span>
                <strong>放入一张你记得的照片</strong>
                <small>当前显示程序化示例场景</small>
              </button>
            )}
          </div>
          <div className="stage-footer">
            <span><i className="live-dot" />实时处理</span>
            <span>PNG / PROJECT JSON</span>
            <span>DEVICE LOCAL</span>
          </div>
        </section>

        <aside className="inspector">
          <div className="inspector-title"><span>{TABS.find((tab) => tab.id === activeTab)?.index}</span><h1>{activeLabel}</h1></div>

          {activeTab === "scene" && (
            <div className="panel-stack">
              <div className="field-group">
                <label className="field-label">输入照片</label>
                <button className="wide-action" onClick={() => imageInputRef.current?.click()}>{imageData ? "更换照片" : "选择本地照片"}<span>→</span></button>
                {imageData && <button className="text-action" onClick={() => setImageData(null)}>移除照片，恢复示例场景</button>}
              </div>
              <div className="field-group">
                <label className="field-label">舞台布局</label>
                <div className="segmented">
                  <button className={state.layout === "archive" ? "selected" : ""} onClick={() => update("layout", "archive")}>档案宽银幕</button>
                  <button className={state.layout === "fullscreen" ? "selected" : ""} onClick={() => update("layout", "fullscreen")}>全屏</button>
                </div>
              </div>
              <div className="fact-card">
                <span>ARCHIVE FRAME</span>
                <strong>980 × 406</strong>
                <p>依据资源审计恢复的宽银幕比例。黑色舞台和对话区域独立存在。</p>
              </div>
              <button className="outline-button" onClick={() => { setState(DEFAULT_STATE); setToast("参数已回到初始状态"); }}>重置全部参数</button>
            </div>
          )}

          {activeTab === "background" && (
            <div className="panel-stack">
              <div className="field-group">
                <label className="field-label">色彩状态</label>
                <div className="preset-grid">
                  {(Object.keys(PRESETS) as PresetName[]).map((key) => (
                    <button key={key} className={state.preset === key ? "selected" : ""} onClick={() => update("preset", key)}>
                      <span className="palette-strip">{PRESETS[key].palette.map((color) => <i key={color} style={{ background: color }} />)}</span>
                      <strong>{PRESETS[key].name}</strong><small>{PRESETS[key].code}</small>
                    </button>
                  ))}
                </div>
              </div>
              <RangeControl label="失焦半径" value={state.blur} max={8} suffix=" px" onChange={(value) => update("blur", value)} />
              <RangeControl label="主要色阶" value={state.levels} min={3} max={10} onChange={(value) => update("levels", value)} />
              <RangeControl label="轮廓压暗" value={state.edge} onChange={(value) => update("edge", value)} />
              <RangeControl label="颗粒与抖动" value={state.grain} onChange={(value) => update("grain", value)} />
              <RangeControl label="高光扩散" value={state.bloom} onChange={(value) => update("bloom", value)} />
              <RangeControl label="雪／浮尘" value={state.snow} onChange={(value) => update("snow", value)} />
            </div>
          )}

          {activeTab === "title" && (
            <div className="panel-stack">
              <label className="check-row"><input type="checkbox" checked={state.showTitle} onChange={(event) => update("showTitle", event.target.checked)} /><span>显示章节标题</span></label>
              <label className="text-field"><span>Episode 编号</span><input value={state.episode} maxLength={3} onChange={(event) => update("episode", event.target.value)} /></label>
              <label className="text-field"><span>主标题</span><input value={state.title} maxLength={18} onChange={(event) => update("title", event.target.value)} /></label>
              <RangeControl label="水平位置" value={state.titleX} suffix="%" onChange={(value) => update("titleX", value)} />
              <RangeControl label="垂直位置" value={state.titleY} suffix="%" onChange={(value) => update("titleY", value)} />
              <RangeControl label="油墨磨损" value={state.distress} onChange={(value) => update("distress", value)} />
              <RangeControl label="横向切片" value={state.slice} onChange={(value) => update("slice", value)} />
              <button className="wide-action" onClick={exportTransparentTitle}>导出透明标题 PNG<span>↓</span></button>
            </div>
          )}

          {activeTab === "date" && (
            <div className="panel-stack">
              <label className="check-row"><input type="checkbox" checked={state.showDate} onChange={(event) => update("showDate", event.target.checked)} /><span>显示日期与记录</span></label>
              <label className="text-field"><span>日期</span><input value={state.date} onChange={(event) => update("date", event.target.value)} /></label>
              <label className="text-field"><span>地点／时间／状态</span><input value={state.dateMeta} onChange={(event) => update("dateMeta", event.target.value)} /></label>
              <RangeControl label="水平位置" value={state.dateX} suffix="%" onChange={(value) => update("dateX", value)} />
              <RangeControl label="垂直位置" value={state.dateY} suffix="%" onChange={(value) => update("dateY", value)} />
              <div className="signal-note"><span>SIGNAL NOTE</span><p>日期层完全由文字生成，可以写地点、温度、档案号或错误日期。</p></div>
            </div>
          )}

          {activeTab === "dialogue" && (
            <div className="panel-stack">
              <label className="check-row"><input type="checkbox" checked={state.showDialogue} onChange={(event) => update("showDialogue", event.target.checked)} /><span>显示对话框</span></label>
              <label className="text-field"><span>说话人</span><input value={state.speaker} onChange={(event) => update("speaker", event.target.value)} /></label>
              <label className="text-field"><span>对话文字</span><textarea value={state.dialogue} rows={4} onChange={(event) => update("dialogue", event.target.value)} /></label>
              <RangeControl label="文字大小" value={state.dialogueSize} min={18} max={42} suffix=" px" onChange={(value) => update("dialogueSize", value)} />
              <RangeControl label="对话框高度位置" value={state.dialogueY} min={52} max={82} suffix="%" onChange={(value) => update("dialogueY", value)} />
              <RangeControl label="黑色底板" value={state.boxOpacity} min={35} max={100} suffix="%" onChange={(value) => update("boxOpacity", value)} />
              <label className="check-row subtle"><input type="checkbox" checked={state.showQuickMenu} onChange={(event) => update("showQuickMenu", event.target.checked)} /><span>显示底部快捷菜单</span></label>
            </div>
          )}

          {activeTab === "export" && (
            <div className="panel-stack">
              <div className="export-card primary-export"><span>COMPOSITE PNG</span><strong>1280 × 720</strong><p>包含背景、标题、日期和对话框。</p><button onClick={exportPng}>导出当前画面</button></div>
              <div className="export-card"><span>PROJECT FILE</span><strong>可继续编辑</strong><p>工程文件会一并保存当前照片与全部参数。</p><div className="button-pair"><button onClick={exportProject}>保存工程</button><button onClick={() => projectInputRef.current?.click()}>载入工程</button></div></div>
              <div className="privacy-block"><strong>本地隐私</strong><p>上传的图片、处理过程和工程参数都留在当前设备。网站不会把照片发送到服务器。</p></div>
            </div>
          )}
        </aside>
      </section>

      <input ref={imageInputRef} className="hidden-input" type="file" accept="image/png,image/jpeg,image/webp" onChange={onImage} />
      <input ref={projectInputRef} className="hidden-input" type="file" accept="application/json,.json" onChange={importProject} />
    </main>
  );
}
