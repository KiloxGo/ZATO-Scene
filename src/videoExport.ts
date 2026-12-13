import { sceneAssetIds } from "./assetLibrary";
import { episodeTitleOpacity } from "./episodeTransition";
import { STAGE, isDynamicAsset } from "./model";
import type { AssetElement, AssetMap, Scene } from "./model";
import { writeMp4 } from "./mp4";
import type { Mp4Sample, Mp4Track } from "./mp4";
import { renderEpisode, renderScene } from "./renderer";
import type { StoredAsset } from "./storage";
import { visibleCharactersAt } from "./videoTimeline";
import type { Segment } from "./videoTimeline";

export const VIDEO_FPS = 30;
const KEYFRAME_INTERVAL = VIDEO_FPS * 2;
const MAX_QUEUE = 6;
const COLOR = { primaries: "bt709", transfer: "bt709", matrix: "bt709", fullRange: false } as const;

export type VideoResult = { blob: Blob; width: number; height: number; codec: Mp4Track["codec"]; frozenGif: boolean };
type MovingPicture = { element: AssetElement; seek: (timeMs: number) => Promise<void>; close: () => void };

const tick = () => new Promise<void>((resolve) => {
  // Unlike setTimeout this is not throttled when the tab is in the background.
  const channel = new MessageChannel();
  channel.port1.onmessage = () => { channel.port1.close(); resolve(); };
  channel.port2.postMessage(null);
});

async function chooseEncoder() {
  if (typeof VideoEncoder === "undefined") return undefined;
  const codecs = ["avc1.640028", "avc1.4d0028", "avc1.420028", "vp09.00.40.08"];
  for (const codec of codecs) for (const height of codec.startsWith("avc1") ? [1080, 720] : [1080]) {
    const config: VideoEncoderConfig = {
      codec, width: height * 16 / 9, height, framerate: VIDEO_FPS, bitrate: height === 1080 ? 10_000_000 : 6_000_000, bitrateMode: "variable",
      latencyMode: "quality", ...(codec.startsWith("avc1") ? { avc: { format: "avc" } } : {}),
    };
    try { if ((await VideoEncoder.isConfigSupported(config)).supported) return config; } catch { /* Try the next codec. */ }
  }
  return undefined;
}

/** A private copy of a clip, so the editor's own preview is left alone. */
async function openClip(asset: StoredAsset): Promise<MovingPicture> {
  const url = URL.createObjectURL(asset.blob);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.className = "runtime-media-element";
  const close = () => { video.removeAttribute("src"); video.load(); video.remove(); URL.revokeObjectURL(url); };
  const settle = (name: "loadeddata" | "seeked", start: () => void) => new Promise<void>((resolve, reject) => {
    const finish = (error?: Error) => {
      window.clearTimeout(timeout);
      video.removeEventListener(name, done);
      video.removeEventListener("error", fail);
      if (error) reject(error); else resolve();
    };
    const done = () => finish();
    const fail = () => finish(new Error(`无法读取视频背景：${asset.name}`));
    const timeout = window.setTimeout(fail, 15000);
    video.addEventListener(name, done);
    video.addEventListener("error", fail);
    start();
  });
  document.body.append(video);
  try { await settle("loadeddata", () => { video.src = url; }); } catch (error) { close(); throw error; }
  return {
    element: video, close,
    seek: async (timeMs) => {
      const time = Number.isFinite(video.duration) && video.duration > 0 ? (timeMs / 1000) % video.duration : timeMs / 1000;
      await settle("seeked", () => { video.currentTime = time; });
    },
  };
}

async function openGif(asset: StoredAsset): Promise<MovingPicture | undefined> {
  if (typeof ImageDecoder === "undefined") return undefined;
  const decoder = new ImageDecoder({ data: await asset.blob.arrayBuffer(), type: "image/gif" });
  await Promise.all([decoder.completed, decoder.tracks.ready]);
  const count = decoder.tracks.selectedTrack?.frameCount ?? 1;
  const ends: number[] = [];
  const canvas = document.createElement("canvas");
  canvas.dataset.mimeType = "image/gif";
  const ctx = canvas.getContext("2d")!;
  for (let index = 0; index < count; index += 1) {
    const { image } = await decoder.decode({ frameIndex: index });
    const duration = (image.duration ?? 0) / 1000;
    // Browsers slow near-zero delays down to a tenth of a second.
    ends.push((ends.at(-1) ?? 0) + (duration <= 10 ? 100 : duration));
    canvas.width = image.displayWidth;
    canvas.height = image.displayHeight;
    image.close();
  }
  let shown = -1;
  return {
    element: canvas, close: () => decoder.close(),
    seek: async (timeMs) => {
      const position = timeMs % ends.at(-1)!;
      const index = ends.findIndex((end) => position < end);
      if (index === shown) return;
      const { image } = await decoder.decode({ frameIndex: index });
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0);
      image.close();
      shown = index;
    },
  };
}

/**
 * Converts to 8-bit BT.709 in the standard 16–235 range. Left to themselves,
 * browsers may encode full range, which players and upload sites often misread,
 * crushing the dark tones this artwork is made of.
 */
function toYuv(rgba: Uint8ClampedArray, width: number, height: number, out: Uint8Array) {
  const row = width * 4;
  for (let i = 0, p = 0; p < rgba.length; i += 1, p += 4) {
    out[i] = (rgba[p] * 11966 + rgba[p + 1] * 40254 + rgba[p + 2] * 4064 + 1081344) >> 16;
  }
  let u = width * height;
  let v = u + u / 4;
  for (let y = 0; y < height; y += 2) {
    for (let p = y * row, end = p + row; p < end; p += 8) {
      const r = rgba[p] + rgba[p + 4] + rgba[p + row] + rgba[p + row + 4];
      const g = rgba[p + 1] + rgba[p + 5] + rgba[p + row + 1] + rgba[p + row + 5];
      const b = rgba[p + 2] + rgba[p + 6] + rgba[p + row + 2] + rgba[p + row + 6];
      out[u++] = (r * -6596 + g * -22189 + b * 28784 + 33685504) >> 18;
      out[v++] = (r * 28784 + g * -26145 + b * -2639 + 33685504) >> 18;
    }
  }
}

function paint(canvas: HTMLCanvasElement, scene: Scene, assets: AssetMap, elapsedMs: number, timeMs: number) {
  if (scene.entryType !== "episode" || !scene.episode) {
    renderScene(canvas, scene, assets, { visibleCharacters: visibleCharactersAt(scene, elapsedMs), timeMs });
    return;
  }
  renderEpisode(canvas, scene.episode);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = `rgba(0, 0, 0, ${1 - episodeTitleOpacity(elapsedMs)})`;
  ctx.fillRect(0, 0, STAGE.width, STAGE.height);
}

/** Draws every frame in order rather than recording the screen: never drops one. */
export async function exportVideo({ segments, durationMs, loadAssets, records, signal, onProgress }: {
  segments: Segment[];
  durationMs: number;
  loadAssets: (ids: Iterable<string>) => Promise<AssetMap>;
  records: StoredAsset[];
  signal: AbortSignal;
  onProgress: (fraction: number) => void;
}): Promise<VideoResult> {
  const config = await chooseEncoder();
  if (!config) throw new Error("这个浏览器不能生成视频。请换用新版 Chrome 或 Edge，并通过 https 打开本页。");
  const assets = new Map(await loadAssets(segments.flatMap(({ scene }) => scene.entryType === "episode" ? [] : sceneAssetIds(scene))));
  await document.fonts.ready;

  const canvas = document.createElement("canvas");
  canvas.width = config.width;
  canvas.height = config.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const yuv = new Uint8Array(config.width * config.height * 1.5);
  const samples: Mp4Sample[] = [];
  let decoderConfig: VideoDecoderConfig | undefined;
  let failure: Error | undefined;
  const encoder = new VideoEncoder({
    output: (chunk, metadata) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      samples.push({ data, key: chunk.type === "key", frame: Math.round(chunk.timestamp * VIDEO_FPS / 1e6) });
      decoderConfig ??= metadata?.decoderConfig;
    },
    error: (error) => { failure = error; },
  });
  let moving: (MovingPicture & { id: string; startMs: number }) | undefined;
  let frozenGif = false;
  try {
    encoder.configure(config);
    const frames = Math.max(1, Math.round(durationMs * VIDEO_FPS / 1000));
    let current = 0;
    let painted = "";
    let backgroundId: string | undefined;
    for (let frame = 0; frame < frames; frame += 1) {
      const timeMs = frame * 1000 / VIDEO_FPS;
      while (current < segments.length - 1 && timeMs >= segments[current + 1].startMs) current += 1;
      const { scene, startMs } = segments[current];
      const isScene = scene.entryType !== "episode";

      const nextId = isScene && scene.background.enabled ? scene.background.assetId : undefined;
      if (nextId !== backgroundId) {
        moving?.close();
        moving = undefined;
        backgroundId = nextId;
        const record = records.find((asset) => asset.id === nextId);
        if (record && isDynamicAsset(assets.get(record.id))) {
          const opened = record.mimeType.startsWith("video/") ? await openClip(record) : await openGif(record);
          if (opened) { moving = { ...opened, id: record.id, startMs: timeMs }; assets.set(record.id, opened.element); }
          else frozenGif = true;
        }
      }
      if (moving) await moving.seek(timeMs - moving.startMs);

      const elapsedMs = timeMs - startMs;
      const state = isScene && !moving && !scene.snow.enabled ? `${current}:${visibleCharactersAt(scene, elapsedMs)}` : "";
      if (!state || state !== painted) {
        paint(canvas, scene, assets, elapsedMs, timeMs);
        toYuv(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, yuv);
      }
      painted = state;

      const picture = new VideoFrame(yuv, {
        format: "I420", codedWidth: canvas.width, codedHeight: canvas.height, colorSpace: COLOR,
        timestamp: Math.round(frame * 1e6 / VIDEO_FPS), duration: Math.round(1e6 / VIDEO_FPS),
      });
      encoder.encode(picture, { keyFrame: frame % KEYFRAME_INTERVAL === 0 });
      picture.close();
      do {
        await tick();
        signal.throwIfAborted();
        if (failure) throw failure;
      } while (encoder.encodeQueueSize > MAX_QUEUE);
      if (frame % 10 === 0) onProgress(frame / frames);
    }
    await encoder.flush();
    if (failure) throw failure;
  } finally {
    moving?.close();
    if (encoder.state !== "closed") encoder.close();
  }
  signal.throwIfAborted();

  const isAvc = config.codec.startsWith("avc1");
  if (isAvc && !decoderConfig?.description) throw new Error("浏览器没有返回完整的视频信息，请重试。");
  const description = decoderConfig?.description;
  const track: Mp4Track = {
    codec: isAvc ? "avc1" : "vp09", width: config.width, height: config.height, fps: VIDEO_FPS,
    // vpcC: version 1, profile 0, level 4.0, 8-bit 4:2:0, BT.709.
    config: isAvc ? bytesOf(description!) : new Uint8Array([1, 0, 0, 0, 0, 40, 0x82, 1, 1, 1, 0, 0]),
    color: { primaries: 1, transfer: 1, matrix: 1, fullRange: false },
  };
  onProgress(1);
  return { blob: writeMp4(track, samples), width: config.width, height: config.height, codec: track.codec, frozenGif };
}

function bytesOf(source: AllowSharedBufferSource) {
  return ArrayBuffer.isView(source) ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength) : new Uint8Array(source);
}
