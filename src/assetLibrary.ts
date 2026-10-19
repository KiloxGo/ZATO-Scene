import { useCallback, useEffect, useRef, useState } from "react";
import { normalizeOriginalBackgroundAsset } from "./assetPreparation";
import type { AssetElement, Scene } from "./model";
import { deleteStoredAsset, saveStoredAssets } from "./storage";
import type { StoredAsset } from "./storage";

type RuntimeAsset = { element: AssetElement; url: string };

function dispose(asset: RuntimeAsset) {
  asset.element.onerror = null;
  if (asset.element instanceof HTMLImageElement) asset.element.onload = null;
  if (asset.element instanceof HTMLVideoElement) {
    asset.element.onloadeddata = null;
    asset.element.pause();
    asset.element.removeAttribute("src");
    asset.element.load();
    asset.element.remove();
  }
  URL.revokeObjectURL(asset.url);
}

export function sceneAssetIds(scene: Scene) {
  return [scene.background.enabled ? scene.background.assetId : undefined,
    ...(scene.sprites.enabled ? scene.sprites.items.filter((sprite) => sprite.visible).map((sprite) => sprite.assetId) : []),
    scene.portrait.enabled && scene.dialogue.enabled ? scene.portrait.assetId : undefined,
  ].filter((id): id is string => Boolean(id));
}

async function mediaFromAsset(asset: StoredAsset): Promise<RuntimeAsset> {
  const normalized = await normalizeOriginalBackgroundAsset(asset);
  if (normalized.blob !== asset.blob) await saveStoredAssets([normalized]);
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(normalized.blob);
    const video = asset.mimeType.startsWith("video/") ? document.createElement("video") : undefined;
    const element = video ?? new Image();
    const timeout = window.setTimeout(() => fail(), 20000);
    const fail = () => {
      window.clearTimeout(timeout);
      dispose({ element, url });
      reject(new Error(`无法读取素材：${asset.name}。可以更换素材后重试。`));
    };
    const loaded = () => {
      window.clearTimeout(timeout);
      element.onerror = null;
      resolve({ element, url });
    };
    element.dataset.mimeType = asset.mimeType;
    element.onerror = fail;
    if (video) {
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.preload = "auto";
      video.className = "runtime-media-element";
      video.onloadeddata = loaded;
      document.body.append(video);
    } else (element as HTMLImageElement).onload = loaded;
    element.src = url;
  });
}

export function useAssetLibrary() {
  const recordsRef = useRef(new Map<string, StoredAsset>());
  const runtimeRef = useRef(new Map<string, RuntimeAsset>());
  const loadingRef = useRef(new Map<string, Promise<RuntimeAsset>>());
  const failedRef = useRef(new Map<string, Error>());
  const thumbnailUrls = useRef(new Map<string, string>());
  const mounted = useRef(true);
  const [records, setRecords] = useState<StoredAsset[]>([]);
  const [images, setImages] = useState(new Map<string, AssetElement>());
  const [urls, setUrls] = useState(new Map<string, string>());
  const [error, setError] = useState("");

  useEffect(() => {
    mounted.current = true;
    const runtime = runtimeRef.current;
    const thumbnails = thumbnailUrls.current;
    return () => {
      mounted.current = false;
      runtime.forEach(dispose);
      runtime.clear();
      thumbnails.forEach((url) => URL.revokeObjectURL(url));
      thumbnails.clear();
    };
  }, []);

  const registerAssets = useCallback((assets: StoredAsset[]) => {
    for (const asset of assets) {
      const previous = recordsRef.current.get(asset.id);
      if (previous === asset) continue;
      const runtime = runtimeRef.current.get(asset.id);
      if (runtime) dispose(runtime);
      runtimeRef.current.delete(asset.id);
      loadingRef.current.delete(asset.id);
      failedRef.current.delete(asset.id);
      const oldUrl = thumbnailUrls.current.get(asset.id);
      if (oldUrl) URL.revokeObjectURL(oldUrl);
      thumbnailUrls.current.set(asset.id, URL.createObjectURL(asset.blob));
      recordsRef.current.set(asset.id, asset);
    }
    setRecords([...recordsRef.current.values()]);
    setUrls(new Map(thumbnailUrls.current));
    setImages(new Map([...runtimeRef.current].map(([id, runtime]) => [id, runtime.element])));
  }, []);

  const ensureAssets = useCallback(async (ids: Iterable<string>) => {
    const unique = [...new Set(ids)];
    const results = await Promise.allSettled(unique.map(async (id) => {
      const existing = runtimeRef.current.get(id);
      if (existing) return existing;
      const failure = failedRef.current.get(id);
      if (failure) throw failure;
      const record = recordsRef.current.get(id);
      if (!record) throw new Error("作品引用的素材缺失，请重新选择素材。");
      let loading = loadingRef.current.get(id);
      if (!loading) {
        loading = mediaFromAsset(record).then((runtime) => {
          if (!mounted.current || recordsRef.current.get(id) !== record) {
            dispose(runtime);
            throw new Error("素材载入已取消");
          }
          runtimeRef.current.set(id, runtime);
          setImages((current) => new Map(current).set(id, runtime.element));
          return runtime;
        }).catch((cause: Error) => { failedRef.current.set(id, cause); throw cause; });
        loadingRef.current.set(id, loading);
      }
      return loading;
    }));
    const failure = results.find((result) => result.status === "rejected");
    if (failure?.status === "rejected") {
      const cause = failure.reason as Error;
      if (mounted.current) setError(cause.message);
      throw cause;
    }
    if (mounted.current) setError("");
    return new Map([...runtimeRef.current].map(([id, runtime]) => [id, runtime.element]));
  }, []);

  const retryAssets = useCallback(() => {
    failedRef.current.clear();
    loadingRef.current.clear();
    setError("");
  }, []);

  const retainAssets = useCallback((ids: Iterable<string>) => {
    const retained = new Set(ids);
    if (runtimeRef.current.size <= 10) return;
    runtimeRef.current.forEach((runtime, id) => {
      if (!retained.has(id)) {
        dispose(runtime);
        runtimeRef.current.delete(id);
        loadingRef.current.delete(id);
      }
    });
    setImages(new Map([...runtimeRef.current].map(([id, runtime]) => [id, runtime.element])));
  }, []);

  const removeAsset = useCallback(async (id: string) => {
    await deleteStoredAsset(id);
    const runtime = runtimeRef.current.get(id);
    if (runtime) dispose(runtime);
    runtimeRef.current.delete(id);
    const url = thumbnailUrls.current.get(id);
    if (url) URL.revokeObjectURL(url);
    thumbnailUrls.current.delete(id);
    recordsRef.current.delete(id);
    loadingRef.current.delete(id);
    failedRef.current.delete(id);
    setRecords([...recordsRef.current.values()]);
    setUrls(new Map(thumbnailUrls.current));
    setImages((current) => { const next = new Map(current); next.delete(id); return next; });
  }, []);

  return { records, images, urls, registerAssets, ensureAssets, retryAssets, retainAssets, removeAsset, error };
}
