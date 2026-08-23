import { ChangeEvent, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cropOriginalBackgroundFrame, normalizeOriginalBackgroundAsset } from "./assetPreparation";
import {
  DEFAULT_EPISODE,
  EPISODE_STORAGE_KEY,
  STAGE,
  cloneScene,
  createEpisodeEntry,
  createProject,
  createScene,
  createSpriteInstance,
  normalizeProject,
  normalizeScene,
  isDynamicAsset,
  setComponentEnabled,
} from "./model";
import type {
  AssetKind,
  AssetElement,
  EpisodeState,
  Mode,
  ProcessingSettings,
  Scene,
  SceneComponentKey,
  SpriteInstance,
  StoryProject,
} from "./model";
import { loadOriginalAssets } from "./originalAssets";
import type { OriginalAsset } from "./originalAssets";
import { PALETTES } from "./palettes";
import type { PaletteName } from "./palettes";
import { parseProjectBundle, serializeProject } from "./projectBundle";
import { renderEpisode, renderScene } from "./renderer";
import { createStandaloneHtml } from "./standaloneExport";
import { isOriginalCgAsset, isOriginalStoredAsset, loadAssets, loadProject, saveAsset, saveProject, saveStoredAssets } from "./storage";
import type { StoredAsset } from "./storage";
import { StoryPlayer } from "./StoryPlayer";

const LEGACY_STORAGE_KEY = "signal-archive-v10";
const MODES: { id: Mode; label: string }[] = [
  { id: "episode", label: "章节标题" },
  { id: "dialogue", label: "场景编辑" },
];

function download(url: string, filename: string) {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
}

function loadEpisodeState(): EpisodeState {
  const saved = window.localStorage.getItem(EPISODE_STORAGE_KEY) ?? window.localStorage.getItem(LEGACY_STORAGE_KEY);
  if (!saved) return DEFAULT_EPISODE;
  try {
    const parsed = JSON.parse(saved);
    return {
      episode: parsed.episode ?? DEFAULT_EPISODE.episode,
      title: parsed.title ?? DEFAULT_EPISODE.title,
      titleSize: parsed.titleSize ?? DEFAULT_EPISODE.titleSize,
      tracking: parsed.tracking ?? DEFAULT_EPISODE.tracking,
      distress: parsed.distress ?? DEFAULT_EPISODE.distress,
      slices: parsed.slices ?? DEFAULT_EPISODE.slices,
    };
  } catch {
    return DEFAULT_EPISODE;
  }
}

function migrateLegacyProject(): StoryProject {
  const project = createProject();
  const saved = window.localStorage.getItem(LEGACY_STORAGE_KEY);
  if (!saved) return project;
  try {
    const legacy = JSON.parse(saved);
    const scene = createScene(1);
    project.scenes = [scene];
    scene.background.processing = {
      ...scene.background.processing,
      palette: legacy.palette ?? scene.background.processing.palette,
      exposure: legacy.exposure ?? scene.background.processing.exposure,
      contrast: legacy.contrast ?? scene.background.processing.contrast,
      threshold: legacy.threshold ?? scene.background.processing.threshold,
      grain: legacy.grain ?? scene.background.processing.grain,
      edge: legacy.edge ?? scene.background.processing.edge,
      blur: legacy.blur ?? scene.background.processing.blur,
      zoom: legacy.zoom ?? scene.background.processing.zoom,
      cropX: legacy.cropX ?? scene.background.processing.cropX,
      cropY: legacy.cropY ?? scene.background.processing.cropY,
    };
    scene.date = {
      ...scene.date,
      text: legacy.date ?? scene.date.text,
      x: legacy.dateX ?? scene.date.x,
      y: legacy.dateY ?? scene.date.y,
    };
    scene.dialogue = {
      ...scene.dialogue,
      text: legacy.dialogue ?? scene.dialogue.text,
      size: legacy.dialogueSize ?? scene.dialogue.size,
      y: legacy.dialogueY ?? scene.dialogue.y,
    };
    scene.menu.enabled = legacy.showMenu ?? scene.menu.enabled;
  } catch {
    return project;
  }
  return project;
}

function preserveOriginalCgTreatment(project: StoryProject, assets: StoredAsset[]): StoryProject {
  const byId = new Map(assets.map((asset) => [asset.id, asset]));
  return {
    ...project,
    scenes: project.scenes.map((scene) => isOriginalCgAsset(byId.get(scene.background.assetId ?? ""))
      ? {
          ...scene,
          background: {
            ...scene.background,
            processing: { ...scene.background.processing, treatment: "original" },
          },
        }
      : scene),
  };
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

function ToggleSection({
  title,
  enabled,
  onToggle,
  children,
}: {
  title: string;
  enabled: boolean;
  onToggle: (enabled: boolean) => void;
  children?: ReactNode;
}) {
  return (
    <section className={`settings-section component-section ${enabled ? "is-on" : "is-off"}`}>
      <header>
        <h2>{title}</h2>
        <button
          type="button"
          className="toggle-switch"
          role="switch"
          aria-checked={enabled}
          aria-label={`${title}开关`}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onToggle(!enabled);
          }}
        >
          <span aria-hidden="true" />
          <b aria-hidden="true" data-state={enabled ? "开" : "关"} />
        </button>
      </header>
      <div className="component-section-body" hidden={!enabled}>
        {children}
      </div>
    </section>
  );
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="segmented-control">
      {options.map((option) => (
        <button key={option.value} className={value === option.value ? "selected" : ""} onClick={() => onChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

function AssetShelf({
  kind,
  assets,
  urls,
  selectedId,
  onSelect,
}: {
  kind: AssetKind;
  assets: StoredAsset[];
  urls: ReadonlyMap<string, string>;
  selectedId?: string;
  onSelect: (id: string) => void;
}) {
  const choices = assets.filter((asset) => asset.kind === kind && !isOriginalStoredAsset(asset));
  if (choices.length === 0) return <p className="empty-assets">还没有可复用的本地素材</p>;
  return (
    <div className={`asset-shelf kind-${kind}`}>
      {choices.map((asset) => (
        <button
          key={asset.id}
          className={selectedId === asset.id ? "selected" : ""}
          title={asset.name}
          onClick={() => onSelect(asset.id)}
        >
          {asset.mimeType.startsWith("video/")
            ? <video src={urls.get(asset.id)} muted loop playsInline preload="metadata" aria-hidden="true" />
            : <img src={urls.get(asset.id)} alt="" />}
          <span>{asset.name}</span>
        </button>
      ))}
    </div>
  );
}

function OriginalAssetShelf({
  kind,
  assets,
  onImport,
}: {
  kind: OriginalAsset["kind"];
  assets: OriginalAsset[];
  onImport: (asset: OriginalAsset) => Promise<void>;
}) {
  const [group, setGroup] = useState("全部");
  const [importingId, setImportingId] = useState<string | null>(null);
  const choices = assets.filter((asset) => asset.kind === kind);
  const groups = ["全部", ...new Set(choices.map((asset) => asset.group))];
  const filtered = choices.filter((asset) => group === "全部" || asset.group === group);

  const importAsset = async (asset: OriginalAsset) => {
    setImportingId(asset.id);
    try {
      await onImport(asset);
    } finally {
      setImportingId(null);
    }
  };

  if (choices.length === 0) return <p className="empty-assets">原作素材目录正在载入</p>;
  return (
    <div className="original-library">
      <div className="asset-filters">
        <select value={group} onChange={(event) => setGroup(event.target.value)} aria-label="素材分类">
          {groups.map((item) => <option key={item}>{item}</option>)}
        </select>
      </div>
      <div className={`asset-shelf original-shelf kind-${kind}`}>
        {filtered.slice(0, 48).map((asset) => (
          <button key={asset.id} title={`${asset.group} / ${asset.name}`} disabled={importingId !== null} onClick={() => importAsset(asset)}>
            <img src={asset.url} loading="lazy" alt="" />
            <span>{importingId === asset.id ? "导入中…" : asset.name}</span>
          </button>
        ))}
      </div>
      {filtered.length > 48 && <p className="asset-result-note">显示前 48 项，请使用分类缩小范围</p>}
    </div>
  );
}

function mediaFromAsset(asset: StoredAsset) {
  return new Promise<{ id: string; element: AssetElement; url: string }>((resolve, reject) => {
    const url = URL.createObjectURL(asset.blob);
    if (asset.mimeType.startsWith("video/")) {
      const video = document.createElement("video");
      video.muted = true;
      video.loop = true;
      video.autoplay = true;
      video.playsInline = true;
      video.preload = "auto";
      video.className = "runtime-media-element";
      video.dataset.mimeType = asset.mimeType;
      video.onloadeddata = () => {
        void video.play().catch(() => undefined);
        resolve({ id: asset.id, element: video, url });
      };
      video.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error(`无法读取视频素材：${asset.name}`));
      };
      document.body.append(video);
      video.src = url;
      return;
    }
    const image = new Image();
    image.dataset.mimeType = asset.mimeType;
    image.onload = () => resolve({ id: asset.id, element: image, url });
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`无法读取素材：${asset.name}`));
    };
    image.src = url;
  });
}

export default function App() {
  const [mode, setMode] = useState<Mode>("episode");
  const [episode, setEpisode] = useState<EpisodeState>(loadEpisodeState);
  const [project, setProject] = useState<StoryProject>(createProject);
  const [draftScene, setDraftScene] = useState<Scene>(() => createScene(1));
  const [activeSceneId, setActiveSceneId] = useState("");
  const [assetImages, setAssetImages] = useState<Map<string, AssetElement>>(new Map());
  const [assetRecords, setAssetRecords] = useState<StoredAsset[]>([]);
  const [assetUrls, setAssetUrls] = useState<Map<string, string>>(new Map());
  const [originalAssets, setOriginalAssets] = useState<OriginalAsset[]>([]);
  const [storageReady, setStorageReady] = useState(false);
  const [saveStatus, setSaveStatus] = useState<"loading" | "saved" | "saving" | "error">("loading");
  const [playing, setPlaying] = useState(false);
  const [fontReady, setFontReady] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const backgroundInputRef = useRef<HTMLInputElement>(null);
  const spriteInputRef = useRef<HTMLInputElement>(null);
  const portraitInputRef = useRef<HTMLInputElement>(null);
  const projectInputRef = useRef<HTMLInputElement>(null);
  const [draggedSceneId, setDraggedSceneId] = useState<string | null>(null);
  const [activeSpriteId, setActiveSpriteId] = useState("");

  const activeScene = useMemo(
    () => project.scenes.find((scene) => scene.id === activeSceneId) ?? draftScene,
    [activeSceneId, draftScene, project.scenes],
  );
  const activeEntryIsStored = project.scenes.some((scene) => scene.id === activeSceneId);
  const activeSprite = activeScene.sprites.items.find((sprite) => sprite.id === activeSpriteId)
    ?? activeScene.sprites.items[0];
  const activeBackgroundAsset = activeScene.background.assetId
    ? assetRecords.find((asset) => asset.id === activeScene.background.assetId)
    : undefined;
  const activeBackgroundIsOriginalCg = isOriginalCgAsset(activeBackgroundAsset);
  const activeBackgroundIsDynamic = activeBackgroundAsset?.mimeType === "image/gif"
    || activeBackgroundAsset?.mimeType.startsWith("video/")
    || false;

  useEffect(() => {
    if (activeSprite?.id !== activeSpriteId) setActiveSpriteId(activeSprite?.id ?? "");
  }, [activeSprite?.id, activeSpriteId]);

  useEffect(() => {
    Promise.all([
      document.fonts.load("30px 'Zato Courier'"),
      document.fonts.load("230px 'Zato Display'"),
    ]).finally(() => setFontReady(true));
  }, []);

  useEffect(() => {
    loadOriginalAssets().then(setOriginalAssets).catch((error) => console.error(error));
  }, []);

  useEffect(() => {
    let cancelled = false;
    const hydrate = async () => {
      try {
        const [storedProject, rawStoredAssets] = await Promise.all([loadProject(), loadAssets()]);
        const visualAssets = rawStoredAssets.filter((asset) => ["background", "sprite", "portrait"].includes(asset.kind));
        const storedAssets = await Promise.all(visualAssets.map(normalizeOriginalBackgroundAsset));
        if (storedAssets.some((asset, index) => asset.blob !== visualAssets[index].blob)) {
          await saveStoredAssets(storedAssets);
        }
        const loadedAssets = await Promise.all(storedAssets.map(mediaFromAsset));
        if (cancelled) {
          loadedAssets.forEach((asset) => {
            URL.revokeObjectURL(asset.url);
            if (asset.element instanceof HTMLVideoElement) {
              asset.element.pause();
              asset.element.remove();
            }
          });
          return;
        }
        const nextProject = preserveOriginalCgTreatment(
          normalizeProject(storedProject?.scenes?.length ? storedProject : migrateLegacyProject()),
          storedAssets,
        );
        setAssetImages(new Map(loadedAssets.map((asset) => [asset.id, asset.element])));
        setAssetRecords(storedAssets);
        setAssetUrls(new Map(loadedAssets.map((asset) => [asset.id, asset.url] as const)));
        setProject(nextProject);
        const firstEntry = nextProject.scenes[0];
        if (!firstEntry) {
          const nextDraft = createScene(1);
          setDraftScene(nextDraft);
          setActiveSceneId(nextDraft.id);
          setMode("episode");
        } else if (firstEntry.entryType === "episode") {
          setActiveSceneId(firstEntry.id);
          setEpisode({ ...DEFAULT_EPISODE, ...firstEntry.episode });
          setMode("episode");
        } else {
          setActiveSceneId(firstEntry.id);
          setMode("dialogue");
        }
        setSaveStatus("saved");
      } catch (error) {
        console.error(error);
        setSaveStatus("error");
      } finally {
        if (!cancelled) setStorageReady(true);
      }
    };
    hydrate();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!storageReady) return;
    const timer = window.setTimeout(() => {
      setSaveStatus("saving");
      saveProject(project).then(() => setSaveStatus("saved")).catch((error) => {
        console.error(error);
        setSaveStatus("error");
      });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [project, storageReady]);

  useEffect(() => {
    window.localStorage.setItem(EPISODE_STORAGE_KEY, JSON.stringify(episode));
  }, [episode]);

  useEffect(() => {
    if (!canvasRef.current) return;
    let frame = 0;
    const draw = (time: number) => {
      if (!canvasRef.current) return;
      if (mode === "episode") renderEpisode(canvasRef.current, episode);
      else if (activeScene) renderScene(canvasRef.current, activeScene, assetImages, { timeMs: time });
      const dynamicBackground = activeScene.background.assetId
        ? isDynamicAsset(assetImages.get(activeScene.background.assetId))
        : false;
      if (mode === "dialogue" && (activeScene?.snow.enabled || dynamicBackground)) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [activeScene, assetImages, episode, fontReady, mode]);

  const updateEpisode = useCallback(<K extends keyof EpisodeState>(key: K, value: EpisodeState[K]) => {
    const next = { ...episode, [key]: value };
    setEpisode(next);
    setProject((currentProject) => ({
      ...currentProject,
      scenes: currentProject.scenes.map((entry) => entry.id === activeSceneId && entry.entryType === "episode"
        ? { ...entry, episode: next, label: `[EP ${next.episode || "?"}] ${next.title || "未命名章节"}` }
        : entry),
    }));
  }, [activeSceneId, episode]);

  const updateScene = useCallback((updater: (scene: Scene) => Scene) => {
    if (!activeEntryIsStored) {
      setDraftScene((current) => updater(normalizeScene(current, 1)));
      return;
    }
    setProject((current) => ({
      ...current,
      scenes: current.scenes.map((scene, index) => scene.id === activeSceneId ? updater(normalizeScene(scene, index + 1)) : scene),
    }));
  }, [activeEntryIsStored, activeSceneId]);

  const patchSceneComponent = useCallback(<K extends keyof Scene>(key: K, patch: Partial<Scene[K]>) => {
    updateScene((scene) => ({
      ...scene,
      [key]: { ...(scene[key] as object), ...patch },
    }));
  }, [updateScene]);

  const toggleSceneComponent = useCallback((component: SceneComponentKey, enabled: boolean) => {
    updateScene((scene) => setComponentEnabled(scene, component, enabled));
  }, [updateScene]);

  const patchSprite = useCallback((spriteId: string, patch: Partial<SpriteInstance>) => {
    updateScene((scene) => ({
      ...scene,
      sprites: {
        ...scene.sprites,
        items: scene.sprites.items.map((sprite) => sprite.id === spriteId ? { ...sprite, ...patch } : sprite),
      },
    }));
  }, [updateScene]);

  const addSprite = useCallback((assetId?: string) => {
    const index = activeScene.sprites.items.length;
    const positions: SpriteInstance["position"][] = ["center", "left", "right"];
    const sprite = {
      ...createSpriteInstance(index + 1, positions[index % positions.length]),
      assetId,
    };
    setActiveSpriteId(sprite.id);
    updateScene((scene) => ({
      ...scene,
      sprites: {
        enabled: true,
        items: [...scene.sprites.items, sprite],
      },
    }));
  }, [activeScene.sprites.items.length, updateScene]);

  const assignSpriteAsset = useCallback((assetId: string) => {
    if (!activeSprite) {
      addSprite(assetId);
      return;
    }
    patchSprite(activeSprite.id, { assetId, visible: true });
    toggleSceneComponent("sprites", true);
  }, [activeSprite, addSprite, patchSprite, toggleSceneComponent]);

  const moveSprite = useCallback((spriteId: string, direction: -1 | 1) => {
    updateScene((scene) => {
      const index = scene.sprites.items.findIndex((sprite) => sprite.id === spriteId);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= scene.sprites.items.length) return scene;
      const items = [...scene.sprites.items];
      [items[index], items[target]] = [items[target], items[index]];
      return { ...scene, sprites: { ...scene.sprites, items } };
    });
  }, [updateScene]);

  const removeSprite = useCallback((spriteId: string) => {
    const index = activeScene.sprites.items.findIndex((sprite) => sprite.id === spriteId);
    const remaining = activeScene.sprites.items.filter((sprite) => sprite.id !== spriteId);
    if (activeSpriteId === spriteId) {
      setActiveSpriteId(remaining[Math.min(index, remaining.length - 1)]?.id ?? "");
    }
    updateScene((scene) => {
      const items = scene.sprites.items.filter((sprite) => sprite.id !== spriteId);
      return {
        ...scene,
        sprites: { ...scene.sprites, enabled: items.length > 0 && scene.sprites.enabled, items },
      };
    });
  }, [activeScene.sprites.items, activeSpriteId, updateScene]);

  const patchProcessing = useCallback((patch: Partial<ProcessingSettings>) => {
    updateScene((scene) => ({
      ...scene,
      background: {
        ...scene.background,
        processing: { ...scene.background.processing, ...patch },
      },
    }));
  }, [updateScene]);

  const applyPalette = useCallback((palette: PaletteName) => {
    patchProcessing({ palette, treatment: "processed", ...PALETTES[palette].tuning });
  }, [patchProcessing]);

  const selectBackgroundAsset = useCallback((assetId: string) => {
    updateScene((scene) => ({
      ...scene,
      background: {
        ...scene.background,
        assetId,
        enabled: true,
        processing: { ...scene.background.processing, treatment: "original" },
      },
    }));
  }, [updateScene]);

  const attachAsset = async (blob: Blob, kind: AssetKind, name: string, source?: StoredAsset["source"]) => {
    try {
      const stored = await saveAsset(blob, kind, name, source);
      setAssetRecords((current) => [...current.filter((asset) => asset.id !== stored.id), stored]);
      const runtime = await mediaFromAsset(stored);
      setAssetImages((current) => new Map(current).set(runtime.id, runtime.element));
      setAssetUrls((current) => new Map(current).set(runtime.id, runtime.url));
      if (kind === "background") {
        updateScene((scene) => ({
          ...scene,
          background: {
            ...scene.background,
            assetId: runtime.id,
            enabled: true,
            processing: { ...scene.background.processing, treatment: "original" },
          },
        }));
      }
      if (kind === "sprite") assignSpriteAsset(runtime.id);
      if (kind === "portrait") patchSceneComponent("portrait", { assetId: runtime.id, enabled: true });
    } catch (error) {
      console.error(error);
      window.alert("素材保存失败，请检查浏览器是否允许本地存储。");
    }
  };

  const chooseAsset = (kind: AssetKind) => (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) attachAsset(file, kind, file.name);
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
        const type = item.types.find((itemType) => itemType.startsWith("image/"));
        if (!type) continue;
        await attachAsset(await item.getType(type), "background", "剪贴板图片");
        return;
      }
      window.alert("剪贴板中没有图片。");
    } catch {
      window.alert("无法读取剪贴板图片，请允许浏览器访问剪贴板。");
    }
  };

  const importOriginalAsset = async (asset: OriginalAsset) => {
    try {
      const response = await fetch(asset.url);
      if (!response.ok) throw new Error("素材文件不存在");
      const source = await response.blob();
      const blob = asset.kind === "background" && asset.group === "背景"
        ? await cropOriginalBackgroundFrame(source)
        : source;
      await attachAsset(blob, asset.kind, `[原作] ${asset.group} - ${asset.name}`, {
        type: "original",
        group: asset.group,
        assetId: asset.id,
      });
    } catch (error) {
      console.error(error);
      window.alert(`无法导入原作素材：${asset.name}`);
    }
  };

  const exportProjectBundle = async () => {
    try {
      setSaveStatus("saving");
      const source = await serializeProject(project, assetRecords);
      const url = URL.createObjectURL(new Blob([source], { type: "application/json" }));
      const safeTitle = (project.title || "未命名作品").replace(/[\\/:*?"<>|]/g, "-");
      download(url, `${safeTitle}.zato.json`);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setSaveStatus("saved");
    } catch (error) {
      console.error(error);
      setSaveStatus("error");
      window.alert("工程导出失败。");
    }
  };

  const importProjectBundle = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!window.confirm("导入工程将替换当前作品。建议先导出当前工程，是否继续？")) return;
    try {
      setSaveStatus("loading");
      const imported = parseProjectBundle(await file.text());
      const visualAssets = imported.assets.filter((asset) => ["background", "sprite", "portrait"].includes(asset.kind));
      const importedAssets = await Promise.all(visualAssets.map(normalizeOriginalBackgroundAsset));
      const normalizedProject = preserveOriginalCgTreatment(normalizeProject(imported.project), importedAssets);
      const runtimeAssets = await Promise.all(importedAssets.map(mediaFromAsset));
      await Promise.all([saveStoredAssets(importedAssets), saveProject(normalizedProject)]);
      setAssetRecords((current) => {
        const merged = new Map(current.map((asset) => [asset.id, asset]));
        importedAssets.forEach((asset) => merged.set(asset.id, asset));
        return [...merged.values()];
      });
      setAssetImages((current) => {
        const merged = new Map(current);
        runtimeAssets.forEach((asset) => {
          const previous = merged.get(asset.id);
          if (previous instanceof HTMLVideoElement && previous !== asset.element) {
            previous.pause();
            previous.remove();
          }
          merged.set(asset.id, asset.element);
        });
        return merged;
      });
      setAssetUrls((current) => {
        const merged = new Map(current);
        runtimeAssets.forEach((asset) => merged.set(asset.id, asset.url));
        return merged;
      });
      setProject(normalizedProject);
      const firstEntry = normalizedProject.scenes[0];
      if (!firstEntry) {
        const nextDraft = createScene(1);
        setDraftScene(nextDraft);
        setActiveSceneId(nextDraft.id);
        setMode("episode");
      } else if (firstEntry.entryType === "episode") {
        setActiveSceneId(firstEntry.id);
        setEpisode({ ...DEFAULT_EPISODE, ...firstEntry.episode });
        setMode("episode");
      } else {
        setActiveSceneId(firstEntry.id);
        setMode("dialogue");
      }
      setSaveStatus("saved");
    } catch (error) {
      console.error(error);
      setSaveStatus("error");
      window.alert(error instanceof Error ? error.message : "工程导入失败。");
    }
  };

  const addScene = () => {
    const scene = activeEntryIsStored ? createScene(project.scenes.length + 1) : normalizeScene(draftScene, project.scenes.length + 1);
    setProject((current) => {
      const scenes = [...current.scenes];
      const activeIndex = scenes.findIndex((entry) => entry.id === activeSceneId);
      scenes.splice(activeIndex < 0 ? scenes.length : activeIndex + 1, 0, scene);
      return { ...current, scenes };
    });
    setActiveSceneId(scene.id);
    setMode("dialogue");
  };

  const addEpisodeEntry = () => {
    const entry = createEpisodeEntry(episode, project.scenes.length + 1);
    setProject((current) => {
      const scenes = [...current.scenes];
      const activeIndex = scenes.findIndex((item) => item.id === activeSceneId);
      scenes.splice(activeIndex < 0 ? scenes.length : activeIndex + 1, 0, entry);
      return { ...current, scenes };
    });
    setActiveSceneId(entry.id);
    setMode("episode");
  };

  const selectEntry = (entry: Scene) => {
    setActiveSceneId(entry.id);
    if (entry.entryType === "episode") {
      setEpisode({ ...DEFAULT_EPISODE, ...entry.episode });
      setMode("episode");
    } else {
      setMode("dialogue");
    }
  };

  const switchWorkspaceMode = (nextMode: Mode) => {
    if (nextMode === "dialogue" && activeScene.entryType === "episode") {
      const dialogueEntry = project.scenes.find((entry) => entry.entryType === "scene");
      if (dialogueEntry) setActiveSceneId(dialogueEntry.id);
      else {
        const nextDraft = createScene(project.scenes.length + 1);
        setDraftScene(nextDraft);
        setActiveSceneId(nextDraft.id);
      }
    }
    if (nextMode === "episode" && activeScene.entryType === "episode") {
      setEpisode({ ...DEFAULT_EPISODE, ...activeScene.episode });
    }
    setMode(nextMode);
  };

  const duplicateActiveScene = () => {
    if (!activeEntryIsStored) return;
    const scene = cloneScene(activeScene, project.scenes.length + 1);
    const activeIndex = project.scenes.findIndex((item) => item.id === activeScene.id);
    setProject((current) => {
      const scenes = [...current.scenes];
      scenes.splice(activeIndex + 1, 0, scene);
      return { ...current, scenes };
    });
    setActiveSceneId(scene.id);
    if (scene.entryType === "episode") setEpisode({ ...DEFAULT_EPISODE, ...scene.episode });
    setMode(scene.entryType === "episode" ? "episode" : "dialogue");
  };

  const deleteActiveScene = () => {
    if (!activeEntryIsStored) return;
    if (project.scenes.length === 1) {
      const nextDraft = createScene(1);
      setProject((current) => ({ ...current, scenes: [] }));
      setDraftScene(nextDraft);
      setActiveSceneId(nextDraft.id);
      setMode("dialogue");
      return;
    }
    const activeIndex = project.scenes.findIndex((scene) => scene.id === activeSceneId);
    const remaining = project.scenes.filter((scene) => scene.id !== activeSceneId);
    setProject((current) => ({ ...current, scenes: remaining }));
    selectEntry(remaining[Math.min(activeIndex, remaining.length - 1)]);
  };

  const moveScene = (direction: -1 | 1) => {
    const index = project.scenes.findIndex((scene) => scene.id === activeSceneId);
    const target = index + direction;
    if (target < 0 || target >= project.scenes.length) return;
    setProject((current) => {
      const scenes = [...current.scenes];
      [scenes[index], scenes[target]] = [scenes[target], scenes[index]];
      return { ...current, scenes };
    });
  };

  const dropSceneBefore = (targetSceneId: string) => {
    if (!draggedSceneId || draggedSceneId === targetSceneId) return;
    setProject((current) => {
      const sourceIndex = current.scenes.findIndex((scene) => scene.id === draggedSceneId);
      const targetIndex = current.scenes.findIndex((scene) => scene.id === targetSceneId);
      if (sourceIndex < 0 || targetIndex < 0) return current;
      const scenes = [...current.scenes];
      const [moved] = scenes.splice(sourceIndex, 1);
      const insertionIndex = sourceIndex < targetIndex ? targetIndex - 1 : targetIndex;
      scenes.splice(insertionIndex, 0, moved);
      return { ...current, scenes };
    });
    setDraggedSceneId(null);
  };

  const exportCurrent = () => {
    const canvas = document.createElement("canvas");
    canvas.width = STAGE.width;
    canvas.height = STAGE.height;
    if (mode === "episode") renderEpisode(canvas, episode);
    else renderScene(canvas, activeScene, assetImages, { timeMs: performance.now() });
    download(canvas.toDataURL("image/png"), `${mode}-${Date.now()}.png`);
  };

  const exportTransparentEpisode = () => {
    const canvas = document.createElement("canvas");
    canvas.width = STAGE.width;
    canvas.height = STAGE.height;
    renderEpisode(canvas, episode, true);
    download(canvas.toDataURL("image/png"), `episode-${episode.episode}-${episode.title || "untitled"}-transparent.png`);
  };

  const exportStandalone = async () => {
    if (project.scenes.length === 0) {
      window.alert("场景序列为空，请先添加场景或章节标题。");
      return;
    }
    try {
      setSaveStatus("saving");
      const html = await createStandaloneHtml(project, assetImages, assetRecords);
      const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
      const safeTitle = (project.title || "未命名作品").replace(/[\\/:*?"<>|]/g, "-");
      download(url, `${safeTitle}.html`);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setSaveStatus("saved");
    } catch (error) {
      console.error(error);
      setSaveStatus("error");
      window.alert("独立 HTML 导出失败。");
    }
  };

  const activeMode = MODES.find((item) => item.id === mode)!;
  const backgroundMissing = mode === "dialogue" && activeScene.background.enabled && !activeScene.background.assetId;
  const saveLabel = saveStatus === "saving" ? "保存中" : saveStatus === "saved" ? "已自动保存" : saveStatus === "error" ? "保存失败" : "正在读取";

  return (
    <main className="game-shell notranslate" translate="no">
      <section className="game-layout">
        <aside className="mode-menu" aria-label="工作区">
          <nav className="workspace-modes">
            {MODES.map((item) => (
              <div className="workspace-mode-row" key={item.id}>
                <button className={mode === item.id ? "selected" : ""} onClick={() => switchWorkspaceMode(item.id)}>
                  <strong>{item.label}</strong>
                </button>
                {item.id === "episode" && <button className="mode-add" onClick={addEpisodeEntry} aria-label="将章节标题添加到作品">＋</button>}
              </div>
            ))}
          </nav>
        </aside>

        <section className="preview-area">
          <div className={`canvas-frame mode-${mode}`}>
            <canvas ref={canvasRef} width={STAGE.width} height={STAGE.height} aria-label={`${activeMode.label}预览`} />
            {backgroundMissing && (
              <div className={`empty-picker ${activeScene.background.layout}`}>
                <button className="empty-picker-file" onClick={() => backgroundInputRef.current?.click()}>选择背景</button>
                <button className="empty-picker-clipboard" aria-label="读取剪贴板图片" title="读取剪贴板图片" onClick={readClipboardImage}>
                  <span className="clipboard-icon" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
          <section className="scene-timeline">
            <header>
              <span>场景序列</span>
              <button onClick={addScene} aria-label="新增场景">＋ 场景</button>
            </header>
            <ol>
              {project.scenes.length === 0 && (
                <li className="timeline-empty">
                  <span>场景序列为空</span>
                </li>
              )}
              {project.scenes.map((scene, index) => (
                <li
                  key={scene.id}
                  className={`${scene.id === activeSceneId ? "selected" : ""} ${draggedSceneId === scene.id ? "dragging" : ""}`}
                  draggable
                  onDragStart={() => setDraggedSceneId(scene.id)}
                  onDragEnd={() => setDraggedSceneId(null)}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={() => dropSceneBefore(scene.id)}
                >
                  <button onClick={() => selectEntry(scene)}>
                    <small>{String(index + 1).padStart(2, "0")}</small>
                    <span>{scene.label}</span>
                    <em>{scene.entryType === "episode" ? "章节标题" : scene.dialogue.text || "空场景"}</em>
                  </button>
                </li>
              ))}
            </ol>
            <div className="timeline-actions">
              <button disabled={!activeEntryIsStored} onClick={() => moveScene(-1)} title="左移">←</button>
              <button disabled={!activeEntryIsStored} onClick={() => moveScene(1)} title="右移">→</button>
              <button disabled={!activeEntryIsStored} onClick={duplicateActiveScene}>复制</button>
              <button disabled={!activeEntryIsStored} onClick={deleteActiveScene}>删除</button>
            </div>
            <button className="play-project" disabled={project.scenes.length === 0} onClick={() => setPlaying(true)}>播放作品 <span>▶</span></button>
          </section>
        </section>

        <aside className="settings-pane">
          {mode === "episode" && (
            <>
              <section className="settings-section">
                <h2>章节</h2>
                <label className="plain-field"><span>Episode 编号</span><input value={episode.episode} maxLength={3} onChange={(event) => updateEpisode("episode", event.target.value)} /></label>
                <label className="plain-field"><span>标题</span><input value={episode.title} maxLength={18} onChange={(event) => updateEpisode("title", event.target.value)} /></label>
              </section>
              <section className="settings-section sliders">
                <h2>字形</h2>
                <Slider label="字号" value={episode.titleSize} min={120} max={270} suffix=" px" onChange={(value) => updateEpisode("titleSize", value)} />
                <Slider label="字距" value={episode.tracking} min={-4} max={18} suffix=" px" onChange={(value) => updateEpisode("tracking", value)} />
                <Slider label="油墨磨损" value={episode.distress} onChange={(value) => updateEpisode("distress", value)} />
                <Slider label="水平错片" value={episode.slices} onChange={(value) => updateEpisode("slices", value)} />
              </section>
              <section className="settings-section action-section">
                <button className="line-button no-divider" onClick={exportTransparentEpisode}>导出透明 PNG<span>→</span></button>
                <button className="line-button" onClick={exportCurrent}>导出黑底 PNG<span>→</span></button>
              </section>
            </>
          )}

          {mode === "dialogue" && (
            <>
              <section className="settings-section project-section">
                <h2>作品</h2>
                <div className="autosave-status"><span>{saveLabel}</span><i /></div>
                <label className="plain-field"><span>作品标题</span><input value={project.title} onChange={(event) => setProject((current) => ({ ...current, title: event.target.value }))} /></label>
                <label className="plain-field"><span>当前场景</span><input value={activeScene.label} onChange={(event) => updateScene((scene) => ({ ...scene, label: event.target.value }))} /></label>
                <button className="line-button" onClick={exportProjectBundle}>导出工程<span>→</span></button>
                <button className="line-button no-divider" onClick={() => projectInputRef.current?.click()}>导入工程<span>←</span></button>
              </section>

              <ToggleSection title="背景" enabled={activeScene.background.enabled} onToggle={(enabled) => toggleSceneComponent("background", enabled)}>
                <button className="line-button" onClick={() => backgroundInputRef.current?.click()}>{activeScene.background.assetId ? "更换背景" : "选择背景"}<span>→</span></button>
                {activeScene.background.assetId && <button className="muted-action" onClick={() => patchSceneComponent("background", { assetId: undefined })}>移除当前背景</button>}
                <p className="setting-label">本地素材库</p>
                <AssetShelf kind="background" assets={assetRecords} urls={assetUrls} selectedId={activeScene.background.assetId} onSelect={selectBackgroundAsset} />
                <p className="setting-label">原作背景与 CG</p>
                <OriginalAssetShelf kind="background" assets={originalAssets} onImport={importOriginalAsset} />
                <p className="setting-label">显示方式</p>
                <Segmented value={activeScene.background.layout} options={[{ value: "framed", label: "框内" }, { value: "fullscreen", label: "全屏" }]} onChange={(layout) => patchSceneComponent("background", { layout })} />
                {activeBackgroundIsDynamic ? (
                  <p className="original-cg-note">GIF / 视频背景保留原始动态画面，不参与色彩处理；大文件会占用较多浏览器本地空间</p>
                ) : activeBackgroundIsOriginalCg ? (
                  <p className="original-cg-note">原作 CG 保留原图，不参与色彩处理</p>
                ) : (
                  <details className="settings-disclosure">
                    <summary>色彩</summary>
                    <div className="palette-list">
                      <button className={activeScene.background.processing.treatment === "original" ? "selected original-option" : "original-option"} onClick={() => patchProcessing({ treatment: "original" })}>
                        <span>原图</span><i><b /><b /><b /><b /><b /></i>
                      </button>
                      {(Object.keys(PALETTES) as PaletteName[]).map((key) => (
                        <button key={key} className={activeScene.background.processing.treatment === "processed" && activeScene.background.processing.palette === key ? "selected" : ""} onClick={() => applyPalette(key)}>
                          <span>{PALETTES[key].label}</span>
                          <i>{PALETTES[key].colors.map((color, index) => <b key={`${color}-${index}`} style={{ background: color }} />)}</i>
                        </button>
                      ))}
                    </div>
                    {activeScene.background.processing.treatment === "processed" && (
                      <div className="inline-sliders">
                        <Slider label="曝光" value={activeScene.background.processing.exposure} max={55} onChange={(exposure) => patchProcessing({ exposure })} />
                        <Slider label="对比度" value={activeScene.background.processing.contrast} onChange={(contrast) => patchProcessing({ contrast })} />
                        <Slider label="色阶压缩" value={activeScene.background.processing.threshold} onChange={(threshold) => patchProcessing({ threshold })} />
                        <Slider label="网点颗粒" value={activeScene.background.processing.grain} onChange={(grain) => patchProcessing({ grain })} />
                        <Slider label="边缘压暗" value={activeScene.background.processing.edge} onChange={(edge) => patchProcessing({ edge })} />
                        <Slider label="失焦" value={activeScene.background.processing.blur} max={8} suffix=" px" onChange={(blur) => patchProcessing({ blur })} />
                      </div>
                    )}
                  </details>
                )}
                <h3>取景</h3>
                <Slider label="缩放" value={activeScene.background.processing.zoom} min={100} max={180} suffix="%" onChange={(zoom) => patchProcessing({ zoom })} />
                <Slider label="水平位置" value={activeScene.background.processing.cropX} suffix="%" onChange={(cropX) => patchProcessing({ cropX })} />
                <Slider label="垂直位置" value={activeScene.background.processing.cropY} suffix="%" onChange={(cropY) => patchProcessing({ cropY })} />
              </ToggleSection>

              <ToggleSection title="日期" enabled={activeScene.date.enabled} onToggle={(enabled) => toggleSceneComponent("date", enabled)}>
                <label className="plain-field"><span>显示文字</span><input value={activeScene.date.text} onChange={(event) => patchSceneComponent("date", { text: event.target.value })} /></label>
                <Slider label="水平位置" value={activeScene.date.x} min={40} max={300} suffix=" px" onChange={(x) => patchSceneComponent("date", { x })} />
                <Slider label="垂直位置" value={activeScene.date.y} min={30} max={85} suffix=" px" onChange={(y) => patchSceneComponent("date", { y })} />
              </ToggleSection>

              <ToggleSection title="立绘" enabled={activeScene.sprites.enabled} onToggle={(enabled) => toggleSceneComponent("sprites", enabled)}>
                <button className="line-button sprite-add-button" onClick={() => addSprite()}><span>＋ 添加立绘</span><b>{activeScene.sprites.items.length}</b></button>

                {activeScene.sprites.items.length > 0 ? (
                  <div className="sprite-layer-list" aria-label="立绘图层">
                    {activeScene.sprites.items.map((sprite, index) => {
                      const asset = assetRecords.find((record) => record.id === sprite.assetId);
                      return (
                        <article key={sprite.id} className={`sprite-layer ${activeSprite?.id === sprite.id ? "selected" : ""} ${sprite.visible ? "" : "is-hidden"}`}>
                          <button type="button" className="sprite-layer-select" onClick={() => setActiveSpriteId(sprite.id)}>
                            <span className="sprite-layer-thumb">
                              {sprite.assetId && assetUrls.get(sprite.assetId)
                                ? <img src={assetUrls.get(sprite.assetId)} alt="" />
                                : <i>+</i>}
                            </span>
                            <span className="sprite-layer-copy">
                              <b>{String(index + 1).padStart(2, "0")}　{sprite.label}</b>
                              <small>{asset?.name ?? "尚未选择素材"}</small>
                            </span>
                          </button>
                          <div className="sprite-layer-actions">
                            <button type="button" title={sprite.visible ? "隐藏" : "显示"} aria-label={sprite.visible ? "隐藏立绘" : "显示立绘"} onClick={() => patchSprite(sprite.id, { visible: !sprite.visible })}>{sprite.visible ? "●" : "○"}</button>
                            <button type="button" title="后移一层" aria-label="后移一层" disabled={index === 0} onClick={() => moveSprite(sprite.id, -1)}>↓</button>
                            <button type="button" title="前移一层" aria-label="前移一层" disabled={index === activeScene.sprites.items.length - 1} onClick={() => moveSprite(sprite.id, 1)}>↑</button>
                            <button type="button" title="删除" aria-label="删除立绘" onClick={() => removeSprite(sprite.id)}>×</button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <p className="empty-assets sprite-empty">这个场景还没有立绘。添加后可分别调整位置与层级。</p>
                )}

                {activeSprite && (
                  <div className="sprite-layer-editor">
                    <h3>当前立绘</h3>
                    <label className="plain-field"><span>图层名称</span><input value={activeSprite.label} onChange={(event) => patchSprite(activeSprite.id, { label: event.target.value })} /></label>
                    <button className="line-button" onClick={() => spriteInputRef.current?.click()}>{activeSprite.assetId ? "更换立绘素材" : "选择立绘素材"}<span>→</span></button>
                    <p className="setting-label">本地素材库</p>
                    <AssetShelf kind="sprite" assets={assetRecords} urls={assetUrls} selectedId={activeSprite.assetId} onSelect={assignSpriteAsset} />
                    <p className="setting-label">原作立绘</p>
                    <OriginalAssetShelf kind="sprite" assets={originalAssets} onImport={importOriginalAsset} />
                    <p className="setting-label">快捷位置</p>
                    <Segmented value={activeSprite.position} options={[{ value: "left", label: "左" }, { value: "center", label: "中" }, { value: "right", label: "右" }]} onChange={(position) => patchSprite(activeSprite.id, { position })} />
                    <Slider label="缩放" value={activeSprite.scale} min={40} max={160} suffix="%" onChange={(scale) => patchSprite(activeSprite.id, { scale })} />
                    <Slider label="水平微调" value={activeSprite.offsetX} min={-500} max={500} suffix=" px" onChange={(offsetX) => patchSprite(activeSprite.id, { offsetX })} />
                    <Slider label="垂直微调" value={activeSprite.offsetY} min={-300} max={300} suffix=" px" onChange={(offsetY) => patchSprite(activeSprite.id, { offsetY })} />
                    <label className="simple-check"><input type="checkbox" checked={activeSprite.flipX} onChange={(event) => patchSprite(activeSprite.id, { flipX: event.target.checked })} /><span>水平翻转</span></label>
                  </div>
                )}
              </ToggleSection>

              <ToggleSection title="右下头像" enabled={activeScene.portrait.enabled} onToggle={(enabled) => toggleSceneComponent("portrait", enabled)}>
                <button className="line-button" onClick={() => portraitInputRef.current?.click()}>{activeScene.portrait.assetId ? "更换头像" : "选择头像"}<span>→</span></button>
                <p className="setting-label">本地素材库</p>
                <AssetShelf kind="portrait" assets={assetRecords} urls={assetUrls} selectedId={activeScene.portrait.assetId} onSelect={(assetId) => patchSceneComponent("portrait", { assetId, enabled: true })} />
                <p className="setting-label">原作头像</p>
                <OriginalAssetShelf kind="portrait" assets={originalAssets} onImport={importOriginalAsset} />
                <Segmented value={activeScene.portrait.position} options={[{ value: "bottom-left", label: "左下" }, { value: "bottom-right", label: "右下" }]} onChange={(position) => patchSceneComponent("portrait", { position })} />
                <Slider label="尺寸" value={activeScene.portrait.size} min={90} max={230} suffix=" px" onChange={(size) => patchSceneComponent("portrait", { size })} />
              </ToggleSection>

              <ToggleSection title="姓名牌" enabled={activeScene.nameplate.enabled} onToggle={(enabled) => toggleSceneComponent("nameplate", enabled)}>
                <label className="plain-field"><span>姓名</span><input value={activeScene.nameplate.text} onChange={(event) => patchSceneComponent("nameplate", { text: event.target.value })} /></label>
              </ToggleSection>

              <ToggleSection title="对话框" enabled={activeScene.dialogue.enabled} onToggle={(enabled) => toggleSceneComponent("dialogue", enabled)}>
                <label className="plain-field"><span>对话文字</span><textarea rows={5} value={activeScene.dialogue.text} onChange={(event) => patchSceneComponent("dialogue", { text: event.target.value })} /></label>
                <Slider label="文字大小" value={activeScene.dialogue.size} min={20} max={42} suffix=" px" onChange={(size) => patchSceneComponent("dialogue", { size })} />
                <Slider label="框体位置" value={activeScene.dialogue.y} min={470} max={580} suffix=" px" onChange={(y) => patchSceneComponent("dialogue", { y })} />
                <Slider label="逐字速度" value={activeScene.dialogue.charactersPerSecond} min={5} max={80} suffix=" 字/秒" onChange={(charactersPerSecond) => patchSceneComponent("dialogue", { charactersPerSecond })} />
              </ToggleSection>

              <ToggleSection title="飘雪" enabled={activeScene.snow.enabled} onToggle={(enabled) => toggleSceneComponent("snow", enabled)}>
                <Slider label="密度" value={activeScene.snow.density} min={5} max={100} onChange={(density) => patchSceneComponent("snow", { density })} />
                <Slider label="速度" value={activeScene.snow.speed} min={5} max={100} onChange={(speed) => patchSceneComponent("snow", { speed })} />
                <Slider label="尺寸" value={activeScene.snow.size} min={1} max={12} suffix=" px" onChange={(size) => patchSceneComponent("snow", { size })} />
                <Slider label="摆动" value={activeScene.snow.drift} min={0} max={80} suffix=" px" onChange={(drift) => patchSceneComponent("snow", { drift })} />
                <label className="color-field"><span>颜色</span><input type="color" value={activeScene.snow.color} onChange={(event) => patchSceneComponent("snow", { color: event.target.value })} /></label>
              </ToggleSection>

              <ToggleSection title="底部菜单" enabled={activeScene.menu.enabled} onToggle={(enabled) => toggleSceneComponent("menu", enabled)} />

              <section className="settings-section action-section">
                <button className="line-button" disabled={project.scenes.length === 0} onClick={() => setPlaying(true)}>播放作品<span>▶</span></button>
                <button className="line-button" disabled={project.scenes.length === 0} onClick={exportStandalone}>导出可播放 HTML<span>→</span></button>
                <button className="line-button no-divider" onClick={exportCurrent}>导出当前画面 PNG<span>→</span></button>
              </section>
            </>
          )}
        </aside>
      </section>

      <img className="site-corner-logo" src="/brand/zato-game-scene-generator.png" alt="Z.A.T.O. Game Scene Generator" />
      <input ref={backgroundInputRef} className="hidden-input" type="file" accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/ogg" onChange={chooseAsset("background")} />
      <input ref={spriteInputRef} className="hidden-input" type="file" accept="image/png,image/webp" onChange={chooseAsset("sprite")} />
      <input ref={portraitInputRef} className="hidden-input" type="file" accept="image/png,image/jpeg,image/webp" onChange={chooseAsset("portrait")} />
      <input ref={projectInputRef} className="hidden-input" type="file" accept=".json,.zato,application/json" onChange={importProjectBundle} />

      {playing && <StoryPlayer project={project} assets={assetImages} onClose={() => setPlaying(false)} />}
    </main>
  );
}
