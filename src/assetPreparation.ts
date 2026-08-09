import { BG_FRAME, STAGE } from "./model";
import type { StoredAsset } from "./storage";

function loadBlobImage(blob: Blob) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("无法读取原作背景素材"));
    };
    image.src = url;
  });
}

function canvasBlob(canvas: HTMLCanvasElement, mimeType: string) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => blob ? resolve(blob) : reject(new Error("无法裁切原作背景素材")),
      mimeType === "image/jpeg" ? "image/jpeg" : "image/png",
      0.96,
    );
  });
}

export async function cropOriginalBackgroundFrame(blob: Blob) {
  const image = await loadBlobImage(blob);
  if (image.naturalWidth !== STAGE.width || image.naturalHeight !== STAGE.height) return blob;

  const canvas = document.createElement("canvas");
  canvas.width = BG_FRAME.width;
  canvas.height = BG_FRAME.height;
  canvas.getContext("2d")!.drawImage(
    image,
    BG_FRAME.x,
    BG_FRAME.y,
    BG_FRAME.width,
    BG_FRAME.height,
    0,
    0,
    BG_FRAME.width,
    BG_FRAME.height,
  );
  return canvasBlob(canvas, blob.type);
}

export async function normalizeOriginalBackgroundAsset(asset: StoredAsset) {
  const isLegacyOriginalBackground = asset.kind === "background" && asset.name.startsWith("[原作] 背景 -");
  if (!isLegacyOriginalBackground) return asset;
  const blob = await cropOriginalBackgroundFrame(asset.blob);
  if (blob === asset.blob) return asset;
  return { ...asset, blob, mimeType: blob.type || asset.mimeType };
}
