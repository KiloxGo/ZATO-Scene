import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cropOriginalBackgroundFrame } from "./assetPreparation";
import { sceneAssetIds, useAssetLibrary } from "./assetLibrary";
import { editorSnapshot, useEditorHistory } from "./editorHistory";
import { Slider, ToggleSection, Segmented } from "./components/EditorControls";
import { AssetFileActions, AssetSources } from "./components/AssetShelf";
import { InfoIcon, Tutorial } from "./components/Tutorial";
import { Modal } from "./components/Modal";
import { Preview } from "./components/Preview";
import { BilibiliLink } from "./components/BilibiliLink";
import { useCanvasPreview } from "./useCanvasPreview";
import {
  DEFAULT_EPISODE,
  EPISODE_STORAGE_KEY,
  STAGE,
  PLAYBACK_SCALE,
  cloneScene,
  createEpisodeEntry,
  createProject,
  createScene,
  createSpriteInstance,
  normalizeProject,
  normalizeScene,
  setComponentEnabled,
} from "./model";
import type {
  AssetKind,
  Mode,
  EpisodeState,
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
import { parseProjectBundle, referencedAssetIds, serializeProject } from "./projectBundle";
import { renderEpisode, renderScene } from "./renderer";
import { createStandaloneHtml } from "./standaloneExport";
import { isOriginalCgAsset, loadAssets, loadProject, saveAsset, saveProject, saveProjectWithAssets } from "./storage";
import type { StoredAsset } from "./storage";
import { StoryPlayer } from "./StoryPlayer";
import { downloadBlob, downloadCanvas } from "./downloads";

const LEGACY_STORAGE_KEY = "signal-archive-v10";
const MODES: { id: Mode; label: string }[] = [
  { id: "episode", label: "章节标题" },
  { id: "dialogue", label: "场景编辑" },
];

function loadEpisodeState(): EpisodeState {
  try {
    const saved = window.localStorage.getItem(EPISODE_STORAGE_KEY) ?? window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!saved) return DEFAULT_EPISODE;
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
  try {
    const saved = window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!saved) return project;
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

export default function App() {
  const { state: editor, setProject, setDraftScene, setEpisode, setActiveSceneId, setMode,
    restore, edit, undo, redo, canUndo, canRedo, protectedAssetIds } = useEditorHistory(loadEpisodeState);
  const { mode, episode, project, draftScene, activeSceneId } = editor;
  const snapshot = useMemo(() => editorSnapshot(editor), [editor]);
  const { records: assetRecords, images: assetImages, urls: assetUrls,
    registerAssets, ensureAssets, retryAssets, retainAssets, removeAsset, error: assetError } = useAssetLibrary();
  const [originalAssets, setOriginalAssets] = useState<OriginalAsset[]>([]);
  const [storageReady, setStorageReady] = useState(false);
  const [saveStatus, setSaveStatus] = useState<"loading" | "saved" | "saving" | "error">("loading");
  const [savedSnapshot, setSavedSnapshot] = useState<StoryProject | null>(null);
  const [notice, setNotice] = useState("");
  const [helpOpen, setHelpOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [panel, setPanel] = useState("content");
  const activePanel = mode === "episode" && panel === "assets" ? "content" : panel;
  const [assetRevision, setAssetRevision] = useState(0);
  const [saveRevision, setSaveRevision] = useState(0);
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
    Promise.allSettled([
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
        const [storedProject, storedAssets] = await Promise.all([loadProject(), loadAssets()]);
        if (storedProject && !Array.isArray(storedProject.scenes)) throw new Error("本地作品结构损坏");
        const nextProject = preserveOriginalCgTreatment(normalizeProject(storedProject ?? migrateLegacyProject()), storedAssets);
        if (cancelled) return;
        registerAssets(storedAssets.filter((asset) => ["background", "sprite", "portrait"].includes(asset.kind)));
        restore(nextProject);
        setStorageReady(true);
        setSaveStatus("saved");
      } catch (error) {
        if (cancelled) return;
        console.error(error);
        setSaveStatus("error");
        setNotice("无法读取本地作品，自动保存已暂停以保护原有数据。请重新载入，或导入备份工程恢复。");
      }
    };
    void hydrate();
    return () => { cancelled = true; };
  }, [registerAssets, restore]);

  useEffect(() => {
    if (!storageReady || importing) return;
    let current = true;
    const persist = () => {
      setSaveStatus("saving");
      void saveProject(snapshot).then(() => {
        if (current) { setSavedSnapshot(snapshot); setSaveStatus("saved"); }
      }).catch((error) => {
        console.error(error);
        if (current) {
          setSaveStatus("error");
          setNotice(error instanceof DOMException && error.name === "QuotaExceededError"
            ? "本地存储空间不足，请先导出工程备份，再到本地素材中删除不用的素材。"
            : "自动保存失败，当前修改仍在编辑器中。可以重试保存，或先导出工程备份。");
        }
      });
      try { window.localStorage.setItem(EPISODE_STORAGE_KEY, JSON.stringify(episode)); }
      catch { /* IndexedDB contains the complete workspace, including the title card. */ }
    };
    const timer = window.setTimeout(persist, 350);
    const flush = () => { window.clearTimeout(timer); persist(); };
    const onVisibility = () => { if (document.visibilityState === "hidden") flush(); };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      current = false;
      window.clearTimeout(timer);
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [snapshot, episode, storageReady, importing, saveRevision]);

  useEffect(() => {
    if (!storageReady || mode !== "dialogue" || playing) return;
    const ids = sceneAssetIds(activeScene);
    void ensureAssets(ids).then(() => retainAssets(ids)).catch(() => undefined);
  }, [activeScene, assetRevision, ensureAssets, mode, storageReady, playing, retainAssets]);

  useEffect(() => {
    if (playing) return;
    const backgroundId = mode === "dialogue" && activeScene.background.enabled ? activeScene.background.assetId : undefined;
    const syncPlayback = () => assetImages.forEach((element, id) => {
      if (!(element instanceof HTMLVideoElement)) return;
      if (id === backgroundId && !playing && !document.hidden) void element.play().catch(() => undefined);
      else element.pause();
    });
    syncPlayback();
    document.addEventListener("visibilitychange", syncPlayback);
    return () => { document.removeEventListener("visibilitychange", syncPlayback); };
  }, [activeScene.background.assetId, activeScene.background.enabled, assetImages, mode, playing]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (playing || document.querySelector("dialog[open]") || (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable=true]"))) return;
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "z") return;
      event.preventDefault();
      if (event.shiftKey) redo(); else undo();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [playing, undo, redo]);

  useCanvasPreview(canvasRef, activeScene, mode, episode, assetImages, fontReady, !playing && !previewOpen);

  const updateEpisode = useCallback(<K extends keyof EpisodeState>(key: K, value: EpisodeState[K]) => {
    edit((current) => {
      const next = { ...current.episode, [key]: value };
      return { ...current, episode: next, project: { ...current.project,
        scenes: current.project.scenes.map((entry) => entry.id === current.activeSceneId && entry.entryType === "episode"
          ? { ...entry, episode: next, label: `[EP ${next.episode || "?"}] ${next.title || "未命名章节"}` } : entry),
      } };
    });
  }, [edit]);

  const updateScene = useCallback((updater: (scene: Scene) => Scene) => {
    if (!activeEntryIsStored) {
      setDraftScene((current) => updater(normalizeScene(current, 1)));
      return;
    }
    setProject((current) => ({
      ...current,
      scenes: current.scenes.map((scene, index) => scene.id === activeSceneId ? updater(normalizeScene(scene, index + 1)) : scene),
    }));
  }, [activeEntryIsStored, activeSceneId, setDraftScene, setProject]);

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
    updateScene((scene) => ({ ...scene, sprites: {
      enabled: true,
      items: scene.sprites.items.map((sprite) => sprite.id === activeSprite.id ? { ...sprite, assetId, visible: true } : sprite),
    } }));
  }, [activeSprite, addSprite, updateScene]);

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
    const existing = source ? assetRecords.find((asset) => asset.source?.assetId === source.assetId && asset.kind === kind) : undefined;
    const stored = existing ?? await saveAsset(blob, kind, name, source);
    if (!existing) registerAssets([stored]);
    await ensureAssets([stored.id]);
    if (kind === "background") selectBackgroundAsset(stored.id);
    if (kind === "sprite") assignSpriteAsset(stored.id);
    if (kind === "portrait") patchSceneComponent("portrait", { assetId: stored.id, enabled: true });
    return stored;
  };

  const chooseAsset = (kind: AssetKind) => (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) void attachAsset(file, kind, file.name).catch((error: Error) => setNotice(error.message));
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
      const existing = assetRecords.find((record) => record.source?.assetId === asset.id && record.kind === asset.kind);
      if (existing) { await attachAsset(existing.blob, asset.kind, existing.name, existing.source); return; }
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
      setExporting(true);
      const source = await serializeProject(snapshot, assetRecords);
      const blob = new Blob([source], { type: "application/json" });
      const safeTitle = (project.title || "未命名作品").replace(/[\\/:*?"<>|]/g, "-");
      downloadBlob(blob, `${safeTitle}.zato.json`);
    } catch (error) {
      console.error(error); setNotice(error instanceof Error ? error.message : "工程导出失败，请重试。");
    } finally { setExporting(false); }
  };

  const importProjectBundle = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!window.confirm("导入工程将替换当前作品。建议先导出当前工程，是否继续？")) return;
    try {
      setImporting(true);
      const imported = parseProjectBundle(await file.text());
      const normalizedProject = preserveOriginalCgTreatment(normalizeProject(imported.project), imported.assets);
      await saveProjectWithAssets(normalizedProject, imported.assets);
      registerAssets(imported.assets);
      restore(normalizedProject);
      setStorageReady(true);
      setNotice("");
      setSaveStatus("saved");
    } catch (error) {
      console.error(error);
      setNotice(error instanceof Error ? error.message : "工程导入失败。");
    } finally { setImporting(false); }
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

  const changeSettingsPanel = (nextPanel: string) => {
    setPanel(nextPanel);
    requestAnimationFrame(() => {
      const target = document.querySelector(nextPanel === "sequence" ? ".scene-timeline" : ".settings-pane");
      if (target instanceof HTMLElement && nextPanel !== "sequence") target.scrollTop = 0;
      if (window.matchMedia("(max-width: 759px)").matches) target?.scrollIntoView({ block: "start" });
    });
  };

  const switchWorkspaceMode = (nextMode: Mode) => {
    if (nextMode === "episode" && panel === "assets") setPanel("content");
    if (nextMode === "dialogue" && activeScene.entryType === "episode") {
      const dialogueEntry = project.scenes.find((entry) => entry.entryType === "scene");
      if (dialogueEntry) setActiveSceneId(dialogueEntry.id);
      else {
        setActiveSceneId(draftScene.id);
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
    edit((current) => {
      const index = current.project.scenes.findIndex((scene) => scene.id === current.activeSceneId);
      const scenes = current.project.scenes.filter((scene) => scene.id !== current.activeSceneId);
      const next = scenes[Math.min(index, scenes.length - 1)];
      const draft = scenes.length === 0 ? createScene(1) : current.draftScene;
      return { ...current, project: { ...current.project, scenes }, draftScene: draft,
        activeSceneId: next?.id ?? draft.id, mode: next?.entryType === "episode" ? "episode" : "dialogue",
        episode: next?.episode ?? current.episode };
    });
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

  const exportCurrent = async () => {
    setExporting(true);
    try {
      const assets = mode === "dialogue" ? await ensureAssets(sceneAssetIds(activeScene)) : assetImages;
      await document.fonts.ready;
      const canvas = document.createElement("canvas");
      canvas.width = STAGE.width; canvas.height = STAGE.height;
      if (mode === "episode") renderEpisode(canvas, episode);
      else renderScene(canvas, activeScene, assets, { timeMs: performance.now() });
      await downloadCanvas(canvas, `${mode}-${Date.now()}.png`);
    } finally { setExporting(false); }
  };

  const exportTransparentEpisode = async () => {
    setExporting(true);
    try {
      await document.fonts.ready;
      const canvas = document.createElement("canvas");
      canvas.width = STAGE.width; canvas.height = STAGE.height;
      renderEpisode(canvas, episode, true);
      await downloadCanvas(canvas, `episode-${episode.episode}-${(episode.title || "untitled").replace(/[\\/:*?"<>|]/g, "-")}-transparent.png`);
    } catch (error) { setNotice(error instanceof Error ? error.message : "图片导出失败，请重试。"); }
    finally { setExporting(false); }
  };

  const exportStandalone = async () => {
    if (project.scenes.length === 0) {
      window.alert("场景序列为空，请先添加场景或章节标题。");
      return;
    }
    try {
      setExporting(true);
      const assets = await ensureAssets(project.scenes.flatMap(sceneAssetIds));
      await document.fonts.ready;
      const html = await createStandaloneHtml(project, assets, assetRecords);
      const blob = new Blob([html], { type: "text/html;charset=utf-8" });
      const safeTitle = (project.title || "未命名作品").replace(/[\\/:*?"<>|]/g, "-");
      downloadBlob(blob, `${safeTitle}.html`);
    } catch (error) {
      console.error(error); setNotice("HTML 导出失败，请检查作品素材后重试。");
    } finally { setExporting(false); }
  };

  const activeMode = MODES.find((item) => item.id === mode)!;
  const backgroundMissing = mode === "dialogue" && activeScene.background.enabled && !activeScene.background.assetId;
  const saveLabel = saveStatus === "error" ? "保存失败" : !storageReady ? "正在读取" : saveStatus === "saving" ? "保存中" : snapshot !== savedSnapshot ? "待保存" : "已自动保存";
  const startPlayback = async () => {
    try { await ensureAssets(sceneAssetIds(project.scenes[0])); setPlaying(true); }
    catch (error) { setNotice(error instanceof Error ? error.message : "无法播放，请检查素材。"); }
  };
  const addExample = async () => {
    if (!storageReady) { setNotice("请先恢复本地存储，再添加示例。"); return; }
    try {
      const original = originalAssets.find((asset) => asset.id === "original:bgs/street.png") ?? originalAssets.find((asset) => asset.group === "背景");
      const example = createScene(project.scenes.length + 2);
      example.label = "示例 · 街道上的对话";
      example.nameplate = { enabled: true, text: "阿莎雅" };
      example.dialogue.text = "这里是你的故事起点。试着修改这句话，再添加下一幕。";
      if (original) {
        const existing = assetRecords.find((asset) => asset.source?.assetId === original.id);
        const response = existing ? undefined : await fetch(original.url);
        if (response && !response.ok) throw new Error("示例背景载入失败");
        const stored = existing ?? await saveAsset(await cropOriginalBackgroundFrame(await response!.blob()), "background", `[原作] 背景 - ${original.name}`, { type: "original", group: "背景", assetId: original.id });
        if (!existing) registerAssets([stored]);
        example.background.assetId = stored.id;
      }
      const title = createEpisodeEntry({ ...DEFAULT_EPISODE, episode: "1", title: "YOUR STORY" });
      setProject((current) => ({ ...current, scenes: [...current.scenes, title, example] }));
      setActiveSceneId(example.id); setMode("dialogue"); setPanel("content");
    } catch (error) { setNotice(error instanceof Error ? error.message : "示例载入失败"); }
  };
  const referenced = referencedAssetIds(snapshot);


  return (
    <main className="game-shell notranslate" translate="no" data-active-panel={activePanel}>
      <header className="editor-toolbar">
        <div className="editor-identity"><span>Z.A.T.O.</span><small>SCENE STUDIO</small></div>
        <div className={`save-indicator status-${saveStatus}`} role="status"><i aria-hidden="true" />{saveLabel}</div>
        <div className="toolbar-actions">
          <button onClick={undo} disabled={!canUndo || !storageReady} title="撤销 (⌘ / Ctrl + Z)" aria-label="撤销">↶</button>
          <button onClick={redo} disabled={!canRedo || !storageReady} title="重做 (Shift + ⌘ / Ctrl + Z)" aria-label="重做">↷</button>
          <span className="toolbar-divider" />
          <button className="help-button" aria-label="使用教程" onClick={(event) => { event.currentTarget.focus(); setHelpOpen(true); }}><InfoIcon /><span>使用教程</span></button>
          <button className="export-trigger" disabled={exporting || importing} onClick={() => setExportOpen(true)}>{exporting ? "导出中…" : "导出"}<span aria-hidden="true">↗</span></button>
        </div>
      </header>
      {(notice || assetError) && <div className="editor-notice" role="alert"><p>{notice || assetError}</p>
        {!storageReady && saveStatus === "error" && <button onClick={() => window.location.reload()}>重新载入</button>}
        {storageReady && saveStatus === "error" && <button onClick={() => { setNotice(""); setSaveRevision((current) => current + 1); }}>重试保存</button>}
        {assetError && <button onClick={() => { retryAssets(); setAssetRevision((current) => current + 1); }}>重试素材</button>}
        {notice && <button onClick={() => setNotice("")} aria-label="关闭提示">×</button>}
      </div>}
      <fieldset className="editor-workspace" disabled={!storageReady || importing || exporting}>
      <section className="game-layout">
        <aside className="mode-menu" aria-label="工作区">
          <nav className="workspace-modes">
            {MODES.map((item) => (
              <div className="workspace-mode-row" key={item.id}>
                <button className={mode === item.id ? "selected" : ""} onClick={() => switchWorkspaceMode(item.id)}>
                  <strong>{item.label}</strong>
                </button>
                {item.id === "episode" && <button className="mode-add" onClick={addEpisodeEntry} aria-label="将章节标题添加到作品" title="将章节标题加入序列">＋</button>}
              </div>
            ))}
          </nav>
        </aside>

        <section className="preview-area">
          <header className="preview-heading"><span>{activeMode.label}<small>{mode === "dialogue" && !activeEntryIsStored ? "草稿 · 未加入序列" : activeEntryIsStored ? "序列中的场景" : "1280 × 720"}</small></span>
            <button onClick={() => setPreviewOpen(true)}>放大预览 <span aria-hidden="true">⤢</span></button></header>
          <div className={`canvas-frame mode-${mode}`}>
            <canvas ref={canvasRef} width={STAGE.width * PLAYBACK_SCALE} height={STAGE.height * PLAYBACK_SCALE} aria-label={`${activeMode.label}预览`} />
            {backgroundMissing && (
              <div className={`empty-picker ${activeScene.background.layout}`}>
                <button className="empty-picker-file" onClick={() => backgroundInputRef.current?.click()}>选择背景</button>
                <button className="empty-picker-clipboard" aria-label="读取剪贴板图片" title="读取剪贴板图片" onClick={readClipboardImage}>
                  <span className="clipboard-icon" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
          <div className="preview-actions">
            <button onClick={mode === "episode" ? addEpisodeEntry : addScene}>{activeEntryIsStored && mode === "dialogue" ? "＋ 新建场景" : "＋ 加入序列"}</button>
            <button disabled={project.scenes.length === 0} onClick={startPlayback}>播放作品 <span aria-hidden="true">▶</span></button>
          </div>
          <section className="scene-timeline" aria-label="场景序列">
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
            <button className="play-project" disabled={project.scenes.length === 0} onClick={startPlayback}>播放作品 <span>▶</span></button>
          </section>
        </section>

        <aside className="settings-pane" aria-label="编辑设置" data-active-panel={activePanel === "sequence" ? "content" : activePanel}>
          <header className="settings-pane-header">
            <div className="settings-pane-title"><h2>{mode === "episode" ? "章节设置" : "场景设置"}</h2><button onClick={() => setLibraryOpen(true)}>管理本地素材 <span aria-hidden="true">↗</span></button></div>
            <nav className="settings-tabs" aria-label="设置分区">
              {[{ id: "content", label: "内容" }, ...(mode === "dialogue" ? [{ id: "assets", label: "素材" }] : []), { id: "style", label: "样式" }].map((item) => <button key={item.id} type="button" aria-pressed={(activePanel === "sequence" ? "content" : activePanel) === item.id} onClick={() => changeSettingsPanel(item.id)}>{item.label}</button>)}
            </nav>
          </header>
          {mode === "episode" && (
            <>
              <section className="settings-section" data-panel="content">
                <h2>章节</h2>
                <div className="chapter-fields">
                  <label className="plain-field"><span>Episode 编号</span><input value={episode.episode} maxLength={3} onChange={(event) => updateEpisode("episode", event.target.value)} /></label>
                  <label className="plain-field"><span>标题</span><input value={episode.title} maxLength={18} onChange={(event) => updateEpisode("title", event.target.value)} /></label>
                </div>
              </section>
              <section className="settings-section sliders" data-panel="style">
                <h2>字形</h2>
                <Slider label="字号" value={episode.titleSize} defaultValue={DEFAULT_EPISODE.titleSize} min={120} max={270} suffix=" px" onChange={(value) => updateEpisode("titleSize", value)} />
                <Slider label="字距" value={episode.tracking} defaultValue={DEFAULT_EPISODE.tracking} min={-4} max={18} suffix=" px" onChange={(value) => updateEpisode("tracking", value)} />
                <Slider label="油墨磨损" value={episode.distress} defaultValue={DEFAULT_EPISODE.distress} onChange={(value) => updateEpisode("distress", value)} />
                <Slider label="水平错片" value={episode.slices} defaultValue={DEFAULT_EPISODE.slices} onChange={(value) => updateEpisode("slices", value)} />
              </section>
            </>
          )}

          {mode === "dialogue" && (
            <>
              <section className="settings-section project-section" data-panel="content">
                <h2>作品信息</h2>

                <label className="plain-field"><span>作品标题</span><input value={project.title} onChange={(event) => setProject((current) => ({ ...current, title: event.target.value }))} /></label>
                <label className="plain-field"><span>当前场景</span><input value={activeScene.label} onChange={(event) => updateScene((scene) => ({ ...scene, label: event.target.value }))} /></label>
              </section>

              <ToggleSection group="content" title="对话框" enabled={activeScene.dialogue.enabled} onToggle={(enabled) => toggleSceneComponent("dialogue", enabled)}>
                <label className="plain-field"><span>对话文字</span><textarea aria-label="对话文字" rows={5} value={activeScene.dialogue.text} onChange={(event) => patchSceneComponent("dialogue", { text: event.target.value })} /></label>
                <Slider label="文字大小" value={activeScene.dialogue.size} defaultValue={24} min={20} max={42} suffix=" px" onChange={(size) => patchSceneComponent("dialogue", { size })} />
                <Slider label="框体位置" value={activeScene.dialogue.y} defaultValue={520} min={470} max={580} suffix=" px" onChange={(y) => patchSceneComponent("dialogue", { y })} />
                <Slider label="逐字速度" value={activeScene.dialogue.charactersPerSecond} defaultValue={28} min={5} max={80} suffix=" 字/秒" onChange={(charactersPerSecond) => patchSceneComponent("dialogue", { charactersPerSecond })} />
              </ToggleSection>

              <ToggleSection group="content" title="姓名牌" enabled={activeScene.nameplate.enabled} onToggle={(enabled) => toggleSceneComponent("nameplate", enabled)}>
                <label className="plain-field"><span>姓名</span><input value={activeScene.nameplate.text} onChange={(event) => patchSceneComponent("nameplate", { text: event.target.value })} /></label>
              </ToggleSection>

              <ToggleSection group="assets" title="背景" enabled={activeScene.background.enabled} onToggle={(enabled) => toggleSceneComponent("background", enabled)}>
                <AssetFileActions label="背景" asset={activeBackgroundAsset} url={assetUrls.get(activeScene.background.assetId ?? "")} onChoose={() => backgroundInputRef.current?.click()} onRemove={() => patchSceneComponent("background", { assetId: undefined })} />
                <p className="setting-label">显示方式</p>
                <Segmented value={activeScene.background.layout} options={[{ value: "framed", label: "框内" }, { value: "fullscreen", label: "全屏" }]} onChange={(layout) => patchSceneComponent("background", { layout })} />
                <AssetSources kind="background" assets={assetRecords} urls={assetUrls} selectedId={activeScene.background.assetId} onSelect={selectBackgroundAsset} originalAssets={originalAssets} onImport={importOriginalAsset} />
              </ToggleSection>
              <section className="settings-section" data-panel="style">
                <h2>背景样式</h2>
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
                        <Slider label="曝光" value={activeScene.background.processing.exposure} defaultValue={PALETTES[activeScene.background.processing.palette].tuning.exposure} max={55} onChange={(exposure) => patchProcessing({ exposure })} />
                        <Slider label="对比度" value={activeScene.background.processing.contrast} defaultValue={PALETTES[activeScene.background.processing.palette].tuning.contrast} onChange={(contrast) => patchProcessing({ contrast })} />
                        <Slider label="色阶压缩" value={activeScene.background.processing.threshold} defaultValue={PALETTES[activeScene.background.processing.palette].tuning.threshold} onChange={(threshold) => patchProcessing({ threshold })} />
                        <Slider label="网点颗粒" value={activeScene.background.processing.grain} defaultValue={PALETTES[activeScene.background.processing.palette].tuning.grain} onChange={(grain) => patchProcessing({ grain })} />
                        <Slider label="边缘压暗" value={activeScene.background.processing.edge} defaultValue={PALETTES[activeScene.background.processing.palette].tuning.edge} onChange={(edge) => patchProcessing({ edge })} />
                        <Slider label="失焦" value={activeScene.background.processing.blur} defaultValue={PALETTES[activeScene.background.processing.palette].tuning.blur} max={8} suffix=" px" onChange={(blur) => patchProcessing({ blur })} />
                      </div>
                    )}
                  </details>
                )}
                <h3>取景</h3>
                <Slider label="缩放" value={activeScene.background.processing.zoom} defaultValue={100} min={100} max={180} suffix="%" onChange={(zoom) => patchProcessing({ zoom })} />
                <Slider label="水平位置" value={activeScene.background.processing.cropX} defaultValue={50} suffix="%" onChange={(cropX) => patchProcessing({ cropX })} />
                <Slider label="垂直位置" value={activeScene.background.processing.cropY} defaultValue={50} suffix="%" onChange={(cropY) => patchProcessing({ cropY })} />
              </section>

              <ToggleSection group="content" title="日期" enabled={activeScene.date.enabled} onToggle={(enabled) => toggleSceneComponent("date", enabled)}>
                <label className="plain-field"><span>显示文字</span><input value={activeScene.date.text} onChange={(event) => patchSceneComponent("date", { text: event.target.value })} /></label>
                <Slider label="水平位置" value={activeScene.date.x} defaultValue={150} min={40} max={300} suffix=" px" onChange={(x) => patchSceneComponent("date", { x })} />
                <Slider label="垂直位置" value={activeScene.date.y} defaultValue={66} min={30} max={85} suffix=" px" onChange={(y) => patchSceneComponent("date", { y })} />
              </ToggleSection>

              <ToggleSection group="assets" title="立绘" enabled={activeScene.sprites.enabled} onToggle={(enabled) => toggleSceneComponent("sprites", enabled)}>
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
                              <b>{String(index + 1).padStart(2, "0")} {sprite.label}</b>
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
                    <AssetFileActions label="立绘素材" asset={assetRecords.find((asset) => asset.id === activeSprite.assetId)} url={assetUrls.get(activeSprite.assetId ?? "")} onChoose={() => spriteInputRef.current?.click()} />
                    <p className="setting-label">快捷位置</p>
                    <Segmented value={activeSprite.position} options={[{ value: "left", label: "左" }, { value: "center", label: "中" }, { value: "right", label: "右" }]} onChange={(position) => patchSprite(activeSprite.id, { position })} />
                    <Slider label="缩放" value={activeSprite.scale} defaultValue={100} min={40} max={160} suffix="%" onChange={(scale) => patchSprite(activeSprite.id, { scale })} />
                    <Slider label="水平微调" value={activeSprite.offsetX} defaultValue={0} min={-500} max={500} suffix=" px" onChange={(offsetX) => patchSprite(activeSprite.id, { offsetX })} />
                    <Slider label="垂直微调" value={activeSprite.offsetY} defaultValue={0} min={-300} max={300} suffix=" px" onChange={(offsetY) => patchSprite(activeSprite.id, { offsetY })} />
                    <label className="simple-check"><input type="checkbox" checked={activeSprite.flipX} onChange={(event) => patchSprite(activeSprite.id, { flipX: event.target.checked })} /><span>水平翻转</span></label>
                    <AssetSources kind="sprite" assets={assetRecords} urls={assetUrls} selectedId={activeSprite.assetId} onSelect={assignSpriteAsset} originalAssets={originalAssets} onImport={importOriginalAsset} />
                  </div>
                )}
              </ToggleSection>

              <ToggleSection group="assets" title="右下头像" enabled={activeScene.portrait.enabled} onToggle={(enabled) => toggleSceneComponent("portrait", enabled)}>
                <AssetFileActions label="头像" asset={assetRecords.find((asset) => asset.id === activeScene.portrait.assetId)} url={assetUrls.get(activeScene.portrait.assetId ?? "")} onChoose={() => portraitInputRef.current?.click()} />
                <p className="setting-label">头像位置</p>
                <Segmented value={activeScene.portrait.position} options={[{ value: "bottom-left", label: "左下" }, { value: "bottom-right", label: "右下" }]} onChange={(position) => patchSceneComponent("portrait", { position })} />
                <Slider label="尺寸" value={activeScene.portrait.size} defaultValue={170} min={90} max={230} suffix=" px" onChange={(size) => patchSceneComponent("portrait", { size })} />
                <AssetSources kind="portrait" assets={assetRecords} urls={assetUrls} selectedId={activeScene.portrait.assetId} onSelect={(assetId) => patchSceneComponent("portrait", { assetId, enabled: true })} originalAssets={originalAssets} onImport={importOriginalAsset} />
              </ToggleSection>

              <ToggleSection title="飘雪" enabled={activeScene.snow.enabled} onToggle={(enabled) => toggleSceneComponent("snow", enabled)}>
                <Slider label="密度" value={activeScene.snow.density} defaultValue={36} min={5} max={100} onChange={(density) => patchSceneComponent("snow", { density })} />
                <Slider label="速度" value={activeScene.snow.speed} defaultValue={35} min={5} max={100} onChange={(speed) => patchSceneComponent("snow", { speed })} />
                <Slider label="尺寸" value={activeScene.snow.size} defaultValue={5} min={1} max={12} suffix=" px" onChange={(size) => patchSceneComponent("snow", { size })} />
                <Slider label="摆动" value={activeScene.snow.drift} defaultValue={24} min={0} max={80} suffix=" px" onChange={(drift) => patchSceneComponent("snow", { drift })} />
                <label className="color-field"><span>颜色</span><input type="color" value={activeScene.snow.color} onChange={(event) => patchSceneComponent("snow", { color: event.target.value })} /></label>
              </ToggleSection>

              <ToggleSection title="底部菜单" enabled={activeScene.menu.enabled} onToggle={(enabled) => toggleSceneComponent("menu", enabled)} />

            </>
          )}
        </aside>
      </section>
      </fieldset>
      <nav className="mobile-panels" aria-label="编辑面板">
        {[{ id: "content", label: "内容", icon: "文" }, { id: "assets", label: "素材", icon: "▧" }, { id: "style", label: "样式", icon: "☷" }, { id: "sequence", label: "序列", icon: "▤" }].map((item) => <button key={item.id} aria-pressed={activePanel === item.id} disabled={mode === "episode" && item.id === "assets"} onClick={() => changeSettingsPanel(item.id)}><span aria-hidden="true">{item.icon}</span>{item.label}{item.id === "sequence" && <small>{project.scenes.length}</small>}</button>)}
      </nav>
      {helpOpen && <Tutorial onClose={() => setHelpOpen(false)} onExample={addExample} />}
      {previewOpen && <Preview scene={activeScene} mode={mode} episode={episode} assets={assetImages} onClose={() => setPreviewOpen(false)} />}
      {exportOpen && <Modal title="保存与导出" onClose={() => setExportOpen(false)} className="export-modal">
        <p className="modal-intro">选择适合这次创作的格式。</p>
        {notice && <p className="export-notice" role="alert">{notice}</p>}
        <div className="export-options">
          <button disabled={!storageReady || exporting || !fontReady} onClick={async () => { try { await exportCurrent(); } catch (error) { setNotice(error instanceof Error ? error.message : "图片导出失败"); } }}><strong>当前画面 PNG <span>↗</span></strong><small>1280 × 720 · 分享一张图片</small></button>
          {mode === "episode" && <button disabled={!storageReady || exporting || !fontReady} onClick={exportTransparentEpisode}><strong>透明标题 PNG <span>↗</span></strong><small>保留透明背景 · 叠加到其他画面</small></button>}
          <button disabled={!storageReady || exporting} onClick={exportProjectBundle}><strong>导出工程 <span>↗</span></strong><small>包含草稿与素材 · 备份或换设备继续编辑</small></button>
          <button disabled={!storageReady || exporting || !project.scenes.length || !fontReady} onClick={exportStandalone}><strong>可播放 HTML <span>↗</span></strong><small>打包场景序列 · 在浏览器打开播放</small></button>
          <button disabled={exporting || importing} onClick={() => projectInputRef.current?.click()}><strong>导入工程 <span>↙</span></strong><small>打开此前导出的 .zato.json 文件</small></button>
        </div>
        <p className="modal-footnote">自动保存位于当前浏览器，建议定期导出工程备份。动态背景导出 PNG 时会截取当前一帧。</p>
      </Modal>}
      {libraryOpen && <Modal title="本地素材" onClose={() => setLibraryOpen(false)}>
        <p className="modal-intro">{assetRecords.length} 项素材。被作品、草稿或撤销记录使用的素材会保留。</p>
        <div className="library-manager">{assetRecords.map((asset) => <div key={asset.id}><span>{asset.name}<small>{(asset.blob.size / 1024 / 1024).toFixed(2)} MB{referenced.has(asset.id) ? " · 使用中" : ""}</small></span><button disabled={protectedAssetIds.has(asset.id)} onClick={() => void removeAsset(asset.id).catch(() => setNotice("素材删除失败，请重试。"))}>删除</button></div>)}</div>
      </Modal>}

      <footer className="site-footer" aria-label="关于项目">
        <img className="site-corner-logo" src="/brand/zato-game-scene-generator.png" alt="Z.A.T.O. Game Scene Generator" />
        <BilibiliLink />
      </footer>
      <input ref={backgroundInputRef} className="hidden-input" type="file" accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/ogg" onChange={chooseAsset("background")} />
      <input ref={spriteInputRef} className="hidden-input" type="file" accept="image/png,image/webp" onChange={chooseAsset("sprite")} />
      <input ref={portraitInputRef} className="hidden-input" type="file" accept="image/png,image/jpeg,image/webp" onChange={chooseAsset("portrait")} />
      <input ref={projectInputRef} className="hidden-input" type="file" accept=".json,.zato,application/json" onChange={importProjectBundle} />

      {playing && <StoryPlayer project={project} assets={assetImages} loadAssets={ensureAssets} onClose={() => setPlaying(false)} />}
    </main>
  );
}
