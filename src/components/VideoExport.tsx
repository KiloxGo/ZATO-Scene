import { useEffect, useMemo, useRef, useState } from "react";
import { downloadBlob } from "../downloads";
import type { AssetMap, Scene } from "../model";
import type { StoredAsset } from "../storage";
import type { VideoResult } from "../videoExport";
import { buildTimeline } from "../videoTimeline";
import type { Pace } from "../videoTimeline";
import { Segmented } from "./EditorControls";
import { Modal } from "./Modal";

const clock = (ms: number) => {
  const seconds = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

export function VideoExport({ title, scenes, current, records, loadAssets, onBusy, onClose }: {
  title: string;
  scenes: Scene[];
  /** What is on the stage now, as opposed to the whole work. */
  current: Scene;
  records: StoredAsset[];
  loadAssets: (ids: Iterable<string>) => Promise<AssetMap>;
  onBusy: (busy: boolean) => void;
  onClose: () => void;
}) {
  const [range, setRange] = useState<"all" | "current">("all");
  const [pace, setPace] = useState<Pace>("normal");
  const [progress, setProgress] = useState<{ fraction: number; leftMs?: number } | null>(null);
  const [result, setResult] = useState<(VideoResult & { url: string }) | null>(null);
  const [error, setError] = useState("");
  const job = useRef<AbortController | null>(null);
  const timeline = useMemo(() => buildTimeline(range === "all" ? scenes : [current], pace), [range, scenes, current, pace]);
  const running = progress !== null;
  const filename = `${(title || "未命名作品").replace(/[\\/:*?"<>|]/g, "-")}.mp4`;

  useEffect(() => () => job.current?.abort(), []);
  useEffect(() => { const url = result?.url; return () => { if (url) URL.revokeObjectURL(url); }; }, [result]);
  useEffect(() => {
    if (!running) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [running]);

  const start = async () => {
    const controller = new AbortController();
    job.current = controller;
    const startedAt = performance.now();
    setError(""); setResult(null); setProgress({ fraction: 0 }); onBusy(true);
    try {
      const { exportVideo } = await import("../videoExport");
      const video = await exportVideo({
        ...timeline, records, loadAssets, signal: controller.signal,
        onProgress: (fraction) => {
          const elapsed = performance.now() - startedAt;
          setProgress({ fraction, leftMs: fraction > 0.03 && elapsed > 1500 ? elapsed / fraction * (1 - fraction) : undefined });
        },
      });
      setResult({ ...video, url: URL.createObjectURL(video.blob) });
      downloadBlob(video.blob, filename);
    } catch (cause) {
      if (!controller.signal.aborted) { console.error(cause); setError(cause instanceof Error ? cause.message : "视频导出失败，请重试。"); }
    } finally {
      job.current = null;
      setProgress(null);
      onBusy(false);
    }
  };
  const close = () => {
    if (running && !window.confirm("视频还没有导出完，要停止吗？")) return;
    job.current?.abort();
    onClose();
  };

  return <Modal title="导出视频" onClose={close} className="video-modal">
    <div className="video-export">
      {result ? <>
        {/* The exported work has no sound, so there is nothing to caption. */}
        <video src={result.url} controls playsInline muted aria-label="导出的视频" />
        <p role="status">已保存 <strong>{filename}</strong>，{clock(timeline.durationMs)}，{(result.blob.size / 1024 / 1024).toFixed(1)} MB。视频没有声音，配乐可以在剪辑软件或投稿时添加。</p>
        {result.codec === "vp09" && <p className="video-note">这个浏览器只能生成 VP9 编码，部分剪辑软件可能打不开。用 Chrome 或 Edge 导出可以得到通用的 H.264。</p>}
        {result.frozenGif && <p className="video-note">这个浏览器读不了 GIF 的动画，视频里的 GIF 背景是静止的。</p>}
        <div className="video-buttons"><button type="button" onClick={() => setResult(null)}>重新设置</button><button type="button" className="is-primary" onClick={() => downloadBlob(result.blob, filename)}>再次下载</button></div>
      </> : running ? <>
        <p className="video-percent" aria-hidden="true">{Math.floor(progress.fraction * 100)}<small>%</small></p>
        <progress max={1} value={progress.fraction} aria-label="导出进度" />
        <p>{progress.leftMs === undefined ? "正在逐帧绘制……" : `大约还要 ${clock(progress.leftMs)}`}。可以切到别的标签页，但不要关闭这一页。</p>
        <div className="video-buttons"><button type="button" onClick={() => job.current?.abort()}>停止导出</button></div>
      </> : <>
        {error && <p className="export-notice" role="alert">{error}</p>}
        <p className="setting-label">内容</p>
        <Segmented value={range} options={[{ value: "all", label: `整部作品 · ${scenes.length} 幕` }, { value: "current", label: "只要这一幕" }]} onChange={setRange} />
        <p className="setting-label">每句说完后的停留</p>
        <Segmented value={pace} options={[{ value: "quick", label: "紧凑" }, { value: "normal", label: "适中" }, { value: "slow", label: "从容" }]} onChange={setPace} />
        <p className="video-summary"><strong>{clock(timeline.durationMs)}</strong><span>MP4 · 最高 1920 × 1080 · 30 帧 · 无声</span></p>
        <p className="video-note">越长的句子停留越久；你设的停顿和「说完自动接下一句」照常生效。</p>
        <div className="video-buttons"><button type="button" className="is-primary" onClick={start}>开始导出</button></div>
      </>}
    </div>
  </Modal>;
}
