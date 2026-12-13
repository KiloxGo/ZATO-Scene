import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { cropOriginalBackgroundFrame } from "./assetPreparation";
import { sceneAssetIds, useAssetLibrary } from "./assetLibrary";
import { describeFigure } from "./catalog";
import { editorSnapshot, useEditorHistory } from "./editorHistory";
import { AssetSources } from "./components/AssetShelf";
import { InfoIcon, Tutorial } from "./components/Tutorial";
import { Modal } from "./components/Modal";
import { Preview } from "./components/Preview";
import { ScriptEditor } from "./components/ScriptEditor";
import { Stage } from "./components/Stage";
import { Tray } from "./components/Tray";
import type { Choice, Selection } from "./components/Tray";
import { VideoExport } from "./components/VideoExport";
import { BilibiliLink } from "./components/BilibiliLink";
import { DEFAULT_EPISODE, EPISODE_STORAGE_KEY, STAGE, cloneScene, createBlankScene, createEpisodeEntry, createProject, createScene,
  createSpriteInstance, isBlankScene, normalizeProject } from "./model";
import type { AssetKind, DialogueLine, EpisodeState, Scene, SpriteInstance, StoryProject } from "./model";
import { loadOriginalAssets } from "./originalAssets";
import type { OriginalAsset } from "./originalAssets";
import { parseProjectBundle, referencedAssetIds, serializeProject } from "./projectBundle";
import { renderEpisode, renderScene } from "./renderer";
import { PORTRAIT_LOOK, continueScene, createLine, expandScenes, getLines, lineCount, resolveLine, setLines } from "./script";
import { createStandaloneHtml } from "./standaloneExport";
import { isOriginalCgAsset, loadAssets, loadProject, saveAsset, saveProject, saveProjectWithAssets } from "./storage";
import type { StoredAsset } from "./storage";
import { StoryPlayer } from "./StoryPlayer";
import { downloadBlob, downloadCanvas } from "./downloads";

const LEGACY_STORAGE_KEY = "signal-archive-v10";
/** The title older versions kept outside the work, if this browser has one. */
function loadEpisodeState(): EpisodeState | undefined {
  try {
    const saved = window.localStorage.getItem(EPISODE_STORAGE_KEY) ?? window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!saved) return undefined;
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
    return undefined;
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

const safeName = (title: string) => (title || "未命名作品").replace(/[\\/:*?"<>|]/g, "-");
const isTouch = () => window.matchMedia("(pointer: coarse)").matches;

export default function App() {
  const { state: editor, edit, editScenes, editScene, setActiveSceneId, restore, undo, redo, canUndo, canRedo, protectedAssetIds } = useEditorHistory();
  const { project, activeSceneId } = editor;
  const { scenes } = project;
  const snapshot = useMemo(() => editorSnapshot(editor), [editor]);
  const { records: assetRecords, images: assetImages, urls: assetUrls,
    registerAssets, ensureAssets, retryAssets, retainAssets, removeAsset, error: assetError } = useAssetLibrary();
  const [originalAssets, setOriginalAssets] = useState<OriginalAsset[]>([]);
  const [storageReady, setStorageReady] = useState(false);
  const [saveStatus, setSaveStatus] = useState<"loading" | "saved" | "saving" | "error">("loading");
  const [savedSnapshot, setSavedSnapshot] = useState<StoryProject | null>(null);
  const [notice, setNotice] = useState("");
  const [dialog, setDialog] = useState<"help" | "preview" | "export" | "library" | "places" | "video" | null>(null);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [assetRevision, setAssetRevision] = useState(0);
  const [saveRevision, setSaveRevision] = useState(0);
  const [playing, setPlaying] = useState<{ startId?: string } | null>(null);
  const [lineCursor, setLineCursor] = useState({ sceneId: "", index: 0 });
  // What is selected belongs to one scene; moving to another scene lets go of it.
  const [selected, setSelected] = useState<{ sceneId: string; key: string } | null>(null);
  const [fontReady, setFontReady] = useState(false);
  const backgroundInputRef = useRef<HTMLInputElement>(null);
  const spriteInputRef = useRef<HTMLInputElement>(null);
  const portraitInputRef = useRef<HTMLInputElement>(null);
  const projectInputRef = useRef<HTMLInputElement>(null);
  const [uploadFromLine, setUploadFromLine] = useState(false);
  const scenesRef = useRef(scenes);
  const addingExample = useRef(false);
  useEffect(() => { scenesRef.current = scenes; }, [scenes]);

  const activeIndex = Math.max(0, scenes.findIndex((scene) => scene.id === activeSceneId));
  const activeScene = scenes[activeIndex];
  const mode = activeScene.entryType === "episode" ? "episode" : "dialogue";
  const episode = activeScene.episode ?? DEFAULT_EPISODE;
  const activeLine = lineCursor.sceneId === activeScene.id ? Math.min(lineCursor.index, lineCount(activeScene) - 1) : 0;
  // What the stage shows: the active scene at the line being written.
  const shownScene = useMemo(() => resolveLine(activeScene, activeLine), [activeScene, activeLine]);
  const blank = useMemo(() => scenes.length === 1 && isBlankScene(scenes[0]), [scenes]);
  const selection: Selection = selected?.sceneId === activeScene.id ? selected.key : null;

  useEffect(() => {
    Promise.allSettled([
      document.fonts.load("30px 'Zato Courier'"),
      document.fonts.load("230px 'Zato Display'"),
    ]).finally(() => setFontReady(true));
  }, []);

  useEffect(() => {
    let timer = 0;
    let cancelled = false;
    const load = (attempt: number) => loadOriginalAssets().then((assets) => { if (!cancelled) setOriginalAssets(assets); }).catch((error) => {
      if (cancelled) return;
      if (attempt < 4) { timer = window.setTimeout(() => void load(attempt + 1), 1000 * 2 ** (attempt - 1)); return; }
      console.error(error);
      setNotice("原作素材目录读取失败，暂时不能选择原作背景和人物。请检查网络后刷新页面，已写的内容不受影响。");
    });
    void load(1);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const hydrate = async () => {
      try {
        const [storedProject, storedAssets] = await Promise.all([loadProject(), loadAssets()]);
        if (storedProject && !Array.isArray(storedProject.scenes)) throw new Error("本地作品结构损坏");
        const source = storedProject ?? migrateLegacyProject();
        const nextProject = preserveOriginalCgTreatment(normalizeProject(source.workspace ? source
          : { ...source, workspace: { activeSceneId: "", episode: loadEpisodeState() } }), storedAssets);
        if (cancelled) return;
        registerAssets(storedAssets.filter((asset) => ["background", "sprite", "portrait"].includes(asset.kind)));
        restore(nextProject);
        const [first] = nextProject.scenes;
        if (nextProject.scenes.length === 1 && isBlankScene(first)) setSelected({ sceneId: first.id, key: "background" });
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
  }, [snapshot, storageReady, importing, saveRevision]);

  useEffect(() => {
    if (!storageReady || mode !== "dialogue" || playing) return;
    const ids = sceneAssetIds(shownScene);
    void ensureAssets(ids).then(() => retainAssets(ids)).catch(() => undefined);
  }, [shownScene, assetRevision, ensureAssets, mode, storageReady, playing, retainAssets]);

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

  const select = useCallback((key: Selection) => {
    // On a phone the keyboard covers the settings; choosing something puts it away.
    if (key && key !== "dialogue" && isTouch() && document.activeElement instanceof HTMLElement) document.activeElement.blur();
    setSelected(key ? { sceneId: activeSceneId, key } : null);
  }, [activeSceneId]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (playing || event.isComposing || document.querySelector("dialog[open]")) return;
      if (event.key === "Escape") { setSelected(null); return; }
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "z") return;
      // The script has one history; the browser's own only knows a single field.
      if (event.target instanceof Element && event.target.closest("input, textarea, select") && !event.target.closest(".script-editor")) return;
      event.preventDefault();
      if (event.shiftKey) redo(); else undo();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [playing, undo, redo]);

  const activate = useCallback((sceneId: string, index: number) => {
    setActiveSceneId(sceneId);
    setLineCursor({ sceneId, index });
  }, [setActiveSceneId]);
  const pick = useCallback((key: string, sceneId: string, index: number) => {
    activate(sceneId, index);
    setSelected({ sceneId, key });
  }, [activate]);
  const editLines = useCallback((sceneId: string, update: (lines: DialogueLine[]) => DialogueLine[], discrete = false) => {
    editScene(sceneId, (scene) => setLines(scene, update(getLines(scene))), discrete);
  }, [editScene]);
  const updateScene = (update: (scene: Scene) => Scene, discrete = false) => editScene(activeScene.id, update, discrete);

  const focusText = (sceneId: string, index: number) => {
    const entry = document.querySelector(`[data-scene="${sceneId}"]`);
    entry?.querySelector<HTMLElement>(`[data-line="${index}"] textarea, .chapter-title`)?.focus();
  };
  /** Put a new entry after another one, or at the very beginning, and go there. */
  const insertEntry = useCallback((entry: Scene, afterId: string | null) => {
    edit((current) => {
      const next = [...current.project.scenes];
      next.splice(next.findIndex((scene) => scene.id === afterId) + 1, 0, entry);
      return { project: { ...current.project, scenes: next }, activeSceneId: entry.id };
    }, true);
    setLineCursor({ sceneId: entry.id, index: 0 });
    if (!isTouch()) requestAnimationFrame(() => focusText(entry.id, 0));
  }, [edit]);
  const addScene = useCallback((afterId: string) => {
    const before = scenesRef.current.slice(0, scenesRef.current.findIndex((scene) => scene.id === afterId) + 1);
    const previous = before.filter((scene) => scene.entryType === "scene").at(-1);
    const number = scenesRef.current.length + 1;
    const scene = previous ? continueScene(previous, number) : createBlankScene(number);
    insertEntry(scene, afterId);
    setSelected({ sceneId: scene.id, key: "background" });
  }, [insertEntry]);
  const addChapter = useCallback((afterId: string | null) => {
    const count = scenesRef.current.filter((scene) => scene.entryType === "episode").length;
    insertEntry(createEpisodeEntry({ ...DEFAULT_EPISODE, episode: String(count + 1), title: "" }), afterId);
  }, [insertEntry]);

  const duplicateEntry = () => {
    const copy = cloneScene(activeScene, scenes.length + 1);
    insertEntry(activeScene.entryType === "episode" ? { ...copy, label: activeScene.label } : copy, activeScene.id);
  };
  const deleteEntry = () => edit((current) => {
    const index = current.project.scenes.findIndex((scene) => scene.id === current.activeSceneId);
    const rest = current.project.scenes.filter((scene) => scene.id !== current.activeSceneId);
    if (rest.length === 0) rest.push(createBlankScene());
    return { project: { ...current.project, scenes: rest }, activeSceneId: rest[Math.min(index, rest.length - 1)].id };
  }, true);
  const moveScene = useCallback((sceneId: string, targetId: string) => editScenes((current) => {
    const source = current.findIndex((scene) => scene.id === sceneId);
    const target = current.findIndex((scene) => scene.id === targetId);
    if (source < 0 || target < 0) return current;
    const next = [...current];
    next.splice(target, 0, ...next.splice(source, 1));
    return next;
  }, true), [editScenes]);

  const addPerson = async (choice: OriginalAsset | string, fromLine: boolean) => {
    const assetId = await importChoice(choice);
    if (!assetId) return;
    const taken = new Set(activeScene.sprites.items.map((sprite) => sprite.position));
    const late = fromLine && activeLine > 0;
    // Two people face each other: one who was alone in the middle makes room.
    const [alone, ...others] = activeScene.sprites.items;
    const makeRoom = !late && alone && others.length === 0 && alone.position === "center" && alone.offsetX === 0;
    const position = alone && others.length === 0 && alone.position !== "right" ? "right" : (["center", "left", "right"] as const).find((name) => !taken.has(name)) ?? "center";
    const sprite: SpriteInstance = { ...createSpriteInstance(activeScene.sprites.items.length + 1, position), ...(late ? {} : { assetId }),
      ...(typeof choice === "object" ? { label: describeFigure(choice.group).person } : {}) };
    updateScene((scene) => ({
      ...scene,
      sprites: { enabled: true, items: [...(scene.sprites.enabled ? scene.sprites.items.map((item) => makeRoom ? { ...item, position: "left" as const } : item) : scene.sprites.items.map((item) => ({ ...item, visible: false }))), sprite] },
      lines: late ? scene.lines.map((line, index) => index === activeLine - 1 ? { ...line, looks: { ...line.looks, [sprite.id]: assetId } } : line) : scene.lines,
    }), true);
    setSelected({ sceneId: activeScene.id, key: sprite.id });
  };
  const removePerson = (spriteId: string) => {
    updateScene((scene) => ({
      ...scene,
      sprites: { ...scene.sprites, items: scene.sprites.items.filter((sprite) => sprite.id !== spriteId) },
      lines: scene.lines.map((line) => ({ ...line, looks: Object.fromEntries(Object.entries(line.looks).filter(([key]) => key !== spriteId)) })),
    }), true);
    setSelected(null);
  };
  /** A new look holds from the line being written until a later line changes it. */
  const chooseLook = async (key: string, choice: Choice) => {
    const value = choice === null || choice === undefined ? choice : await importChoice(choice);
    if (choice && !value) return;
    updateScene((scene) => {
      const lines = getLines(scene).map((line, index) => {
        if (index !== activeLine) return line;
        const looks = { ...line.looks };
        if (value === undefined) delete looks[key]; else looks[key] = value;
        return { ...line, looks };
      });
      const portrait = key === PORTRAIT_LOOK && value && !scene.portrait.enabled ? { ...scene.portrait, enabled: true, assetId: value } : scene.portrait;
      return setLines({ ...scene, portrait }, lines);
    }, true);
  };
  const chooseBackground = async (choice: OriginalAsset | string) => {
    const assetId = await importChoice(choice);
    if (assetId) updateScene((scene) => ({ ...scene, background: { ...scene.background, assetId, enabled: true,
      processing: { ...scene.background.processing, treatment: "original" } } }), true);
  };

  const storeAsset = async (blob: Blob, kind: AssetKind, name: string, source?: StoredAsset["source"]) => {
    const existing = source ? assetRecords.find((asset) => asset.source?.assetId === source.assetId && asset.kind === kind) : undefined;
    const stored = existing ?? await saveAsset(blob, kind, name, source);
    if (!existing) registerAssets([stored]);
    await ensureAssets([stored.id]);
    return stored;
  };

  const attachAsset = async (blob: Blob, kind: AssetKind, name: string) => {
    const { id } = await storeAsset(blob, kind, name);
    if (kind === "background") await chooseBackground(id);
    else if (kind === "portrait") await chooseLook(PORTRAIT_LOOK, id);
    else if (activeScene.sprites.items.some((sprite) => sprite.id === selection)) await chooseLook(selection!, id);
    else await addPerson(id, uploadFromLine);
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

  const storeOriginalAsset = async (asset: OriginalAsset) => {
    const existing = assetRecords.find((record) => record.source?.assetId === asset.id && record.kind === asset.kind);
    if (existing) return storeAsset(existing.blob, asset.kind, existing.name, existing.source);
    const response = await fetch(asset.url);
    if (!response.ok) throw new Error("素材文件不存在");
    const source = await response.blob();
    const blob = asset.kind === "background" && asset.group === "背景"
      ? await cropOriginalBackgroundFrame(source)
      : source;
    return storeAsset(blob, asset.kind, `[原作] ${asset.group} - ${asset.name}`, {
      type: "original",
      group: asset.group,
      assetId: asset.id,
    });
  };

  /** Turns a choice from the catalogue or this browser into a stored asset id. */
  const importChoice = async (choice: OriginalAsset | string) => {
    try { return typeof choice === "string" ? (await ensureAssets([choice]), choice) : (await storeOriginalAsset(choice)).id; }
    catch (error) {
      console.error(error);
      setNotice("素材载入失败，请检查网络后重试。");
      return undefined;
    }
  };

  const exportProjectBundle = async () => {
    try {
      setExporting(true);
      const source = await serializeProject(snapshot, assetRecords);
      const blob = new Blob([source], { type: "application/json" });
      downloadBlob(blob, `${safeName(project.title)}.zato.json`);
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

  const exportCurrent = async () => {
    setExporting(true);
    try {
      const assets = mode === "dialogue" ? await ensureAssets(sceneAssetIds(shownScene)) : assetImages;
      await document.fonts.ready;
      const canvas = document.createElement("canvas");
      canvas.width = STAGE.width; canvas.height = STAGE.height;
      if (mode === "episode") renderEpisode(canvas, episode);
      else renderScene(canvas, shownScene, assets, { timeMs: performance.now() });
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
    try {
      setExporting(true);
      const assets = await ensureAssets(expandScenes(project.scenes).flatMap(sceneAssetIds));
      await document.fonts.ready;
      const html = await createStandaloneHtml(project, assets, assetRecords);
      const blob = new Blob([html], { type: "text/html;charset=utf-8" });
      downloadBlob(blob, `${safeName(project.title)}.html`);
    } catch (error) {
      console.error(error); setNotice("HTML 导出失败，请检查作品素材后重试。");
    } finally { setExporting(false); }
  };

  const backgroundMissing = mode === "dialogue" && activeScene.background.enabled && !activeScene.background.assetId;
  const saveLabel = saveStatus === "error" ? "保存失败" : !storageReady ? "正在读取" : saveStatus === "saving" ? "保存中" : snapshot !== savedSnapshot ? "待保存" : "已自动保存";
  const startPlayback = async (from?: Scene) => {
    try { await ensureAssets(sceneAssetIds(from ?? expandScenes(scenes)[0])); setPlaying({ startId: from?.id }); }
    catch (error) { setNotice(error instanceof Error ? error.message : "无法播放，请检查素材。"); }
  };
  const addExample = async () => {
    if (!storageReady) { setNotice("请先恢复本地存储，再添加示例。"); return; }
    if (addingExample.current) return;
    addingExample.current = true;
    const slow = window.setTimeout(() => setNotice("正在载入示例……"), 600);
    try {
      // On a slow connection the catalogue may still be on its way.
      const catalogue = await loadOriginalAssets();
      const find = async (id: string) => {
        const asset = catalogue.find((item) => item.id === id);
        if (!asset) throw new Error(`Missing original asset: ${id}`);
        return (await storeOriginalAsset(asset)).id;
      };
      const [street, calm, angry] = await Promise.all(["original:bgs/street.png", "original:sprites/marina/uniform/muneutral.png", "original:sprites/marina/uniform/muangry.png"].map(find));
      const base = createScene(scenes.length + 2);
      const marina = { ...createSpriteInstance(1, "left"), label: "玛丽娜", assetId: calm };
      base.label = "示例 · 街道上的对话";
      base.background.assetId = street;
      base.sprites = { enabled: true, items: [marina] };
      const example = setLines(base, [
        { ...getLines(base)[0], text: "这里是你的故事起点。雪落得很慢。" },
        createLine({ speaker: "玛丽娜", text: "你又在发呆。" }),
        createLine({ speaker: "玛丽娜", text: "我说，你到底有没有在听？", pause: 1, looks: { [marina.id]: angry } }),
      ]);
      const title = createEpisodeEntry({ ...DEFAULT_EPISODE, episode: "1", title: "YOUR STORY" });
      edit((current) => ({ project: { ...current.project, scenes: [
        // Something may have been written while the pictures were loading.
        ...(current.project.scenes.length === 1 && isBlankScene(current.project.scenes[0]) ? [] : current.project.scenes), title, example] }, activeSceneId: example.id }), true);
      setLineCursor({ sceneId: example.id, index: 0 });
      window.clearTimeout(slow);
      setNotice("");
    } catch (error) {
      window.clearTimeout(slow);
      console.error(error);
      setNotice("示例载入失败，请检查网络后重试。");
    } finally { addingExample.current = false; }
  };
  const referenced = referencedAssetIds(snapshot);


  const locked = !storageReady || importing || exporting;
  const numberOf = scenes.slice(0, activeIndex + 1).filter((scene) => scene.entryType === "scene").length;
  return (
    <main className="game-shell notranslate" translate="no">
      <header className="editor-toolbar">
        <div className="editor-identity"><span>Z.A.T.O.</span><small>SCENE STUDIO</small></div>
        <input className="work-title" aria-label="作品标题" title="作品标题" value={project.title} disabled={locked}
          onChange={(event) => { const title = event.target.value; edit((current) => ({ ...current, project: { ...current.project, title } })); }} />
        <div className={`save-indicator status-${saveStatus}`} role="status"><i aria-hidden="true" />{saveLabel}</div>
        <div className="toolbar-actions">
          <button onClick={undo} disabled={!canUndo || !storageReady} title="撤销 (⌘ / Ctrl + Z)" aria-label="撤销">↶</button>
          <button onClick={redo} disabled={!canRedo || !storageReady} title="重做 (Shift + ⌘ / Ctrl + Z)" aria-label="重做">↷</button>
          <button className="help-button" aria-label="使用教程" title="使用教程" onClick={(event) => { event.currentTarget.focus(); setDialog("help"); }}><InfoIcon /></button>
          <button className="play-work" disabled={locked} aria-label="播放作品" onClick={() => startPlayback()}><span>播放作品</span><b aria-hidden="true">▶</b></button>
          <button className="export-trigger" disabled={exporting || importing} onClick={() => setDialog("export")}>{exporting ? "导出中…" : "导出"}</button>
        </div>
      </header>
      {(notice || assetError) && <div className="editor-notice" role="alert"><p>{notice || assetError}</p>
        {!storageReady && saveStatus === "error" && <button onClick={() => window.location.reload()}>重新载入</button>}
        {storageReady && saveStatus === "error" && <button onClick={() => { setNotice(""); setSaveRevision((current) => current + 1); }}>重试保存</button>}
        {assetError && <button onClick={() => { retryAssets(); setAssetRevision((current) => current + 1); }}>重试素材</button>}
        {notice && <button onClick={() => setNotice("")} aria-label="关闭提示">×</button>}
      </div>}
      <fieldset className="editor-workspace" disabled={locked}>
      <div className="game-layout">
        <section className="preview-area" aria-label="画面">
          <Stage scene={shownScene} mode={mode} episode={episode} assets={assetImages} fontReady={fontReady} enabled={!playing && dialog !== "preview"}
            label={mode === "episode" ? "章节标题预览" : "场景预览"} selection={selection} onSelect={select} onEditText={() => focusText(activeScene.id, activeLine)}
            onPlace={(spriteId, placement) => updateScene((scene) => ({ ...scene, sprites: { ...scene.sprites, items: scene.sprites.items.map((sprite) => sprite.id === spriteId ? { ...sprite, ...placement } : sprite) } }), true)}>
            {backgroundMissing && (
              <div className={`empty-picker ${activeScene.background.layout} ${shownScene.sprites.enabled && shownScene.sprites.items.some((sprite) => sprite.visible && sprite.assetId) ? "is-aside" : ""}`}>
                <button className="empty-picker-file" onClick={() => select("background")}>选择背景</button>
                <button className="empty-picker-clipboard" aria-label="读取剪贴板图片" title="读取剪贴板图片" onClick={readClipboardImage}>
                  <span className="clipboard-icon" aria-hidden="true" />
                </button>
              </div>
            )}
          </Stage>
          <Tray scene={activeScene} shown={shownScene} line={activeLine} number={numberOf} position={{ first: activeIndex === 0, last: activeIndex === scenes.length - 1 }}
            selection={selection} scenes={scenes} assets={assetRecords} urls={assetUrls} originalAssets={originalAssets}
            actions={{
              select, edit: updateScene, chooseBackground, chooseLook, addPerson, removePerson, duplicateEntry, deleteEntry,
              editAll: (update, discrete) => editScenes((current) => current.map((scene) => scene.entryType === "scene" ? update(scene) : scene), discrete),
              upload: (kind, fromLine = false) => {
                setUploadFromLine(fromLine);
                ({ background: backgroundInputRef, sprite: spriteInputRef, portrait: portraitInputRef })[kind].current?.click();
              },
              openLibrary: () => setDialog("places"), enlarge: () => setDialog("preview"),
              moveEntry: (direction) => moveScene(activeScene.id, scenes[activeIndex + direction].id),
            }} />
        </section>
        <aside className="script-pane" aria-label="剧本">
          <ScriptEditor scenes={scenes} activeSceneId={activeScene.id} activeLine={activeLine} blank={blank} assets={assetRecords} urls={assetUrls}
            onActivate={activate} onEditLines={editLines} onEditScene={editScene} onPick={pick} onAddScene={addScene} onAddChapter={addChapter}
            onMoveScene={moveScene} onPlay={() => void startPlayback(shownScene)} onExample={() => void addExample()} />
          <footer className="site-footer" aria-label="关于项目">
            <img className="site-corner-logo" src="/brand/zato-game-scene-generator.png" alt="Z.A.T.O. Game Scene Generator" />
            <BilibiliLink />
          </footer>
        </aside>
      </div>
      </fieldset>
      {dialog === "help" && <Tutorial onClose={() => setDialog(null)} onExample={addExample} />}
      {dialog === "preview" && <Preview scene={shownScene} mode={mode} episode={episode} assets={assetImages} onClose={() => setDialog(null)} />}
      {dialog === "places" && <Modal title="全部背景" onClose={() => setDialog(null)} className="places-modal">
        <AssetSources kind="background" assets={assetRecords} urls={assetUrls} selectedId={activeScene.background.assetId} originalAssets={originalAssets}
          onSelect={(id) => { setDialog(null); void chooseBackground(id); }} onImport={async (asset) => { await chooseBackground(asset); setDialog(null); }} />
      </Modal>}
      {dialog === "export" && <Modal title="保存与导出" onClose={() => setDialog(null)} className="export-modal">
        <p className="modal-intro">选择适合这次创作的格式。</p>
        {notice && <p className="export-notice" role="alert">{notice}</p>}
        <div className="export-options">
          <button disabled={!storageReady || exporting || !fontReady} onClick={() => setDialog("video")}><strong>视频 MP4 <span>↗</span></strong><small>自动播放整段故事 · 投稿 B 站或导入剪辑软件</small></button>
          <button disabled={!storageReady || exporting || !fontReady} onClick={async () => { try { await exportCurrent(); } catch (error) { setNotice(error instanceof Error ? error.message : "图片导出失败"); } }}><strong>当前画面 PNG <span>↗</span></strong><small>1280 × 720 · 分享一张图片</small></button>
          {mode === "episode" && <button disabled={!storageReady || exporting || !fontReady} onClick={exportTransparentEpisode}><strong>透明标题 PNG <span>↗</span></strong><small>保留透明背景 · 叠加到其他画面</small></button>}
          <button disabled={!storageReady || exporting || !fontReady} onClick={exportStandalone}><strong>可播放 HTML <span>↗</span></strong><small>打包整部作品 · 观众自己点击推进</small></button>
          <button disabled={!storageReady || exporting} onClick={exportProjectBundle}><strong>导出工程 <span>↗</span></strong><small>包含剧本与素材 · 备份或换设备继续编辑</small></button>
          <button disabled={exporting || importing} onClick={() => projectInputRef.current?.click()}><strong>导入工程 <span>↙</span></strong><small>打开此前导出的 .zato.json 文件</small></button>
        </div>
        <p className="modal-footnote">自动保存位于当前浏览器，建议定期导出工程备份。动态背景导出 PNG 时会截取当前一帧。<button type="button" onClick={() => setDialog("library")}>管理本地素材</button></p>
      </Modal>}
      {dialog === "video" && <VideoExport title={project.title} scenes={scenes} current={activeScene} records={assetRecords} loadAssets={ensureAssets}
        onBusy={setExporting} onClose={() => setDialog(null)} />}
      {dialog === "library" && <Modal title="本地素材" onClose={() => setDialog(null)}>
        <p className="modal-intro">{assetRecords.length} 项素材。被作品或撤销记录使用的素材会保留。</p>
        <div className="library-manager">{assetRecords.map((asset) => <div key={asset.id}><span>{asset.name}<small>{(asset.blob.size / 1024 / 1024).toFixed(2)} MB{referenced.has(asset.id) ? " · 使用中" : ""}</small></span><button disabled={protectedAssetIds.has(asset.id)} onClick={() => void removeAsset(asset.id).catch(() => setNotice("素材删除失败，请重试。"))}>删除</button></div>)}</div>
      </Modal>}

      <input ref={backgroundInputRef} className="hidden-input" type="file" accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/ogg" onChange={chooseAsset("background")} />
      <input ref={spriteInputRef} className="hidden-input" type="file" accept="image/png,image/webp" onChange={chooseAsset("sprite")} />
      <input ref={portraitInputRef} className="hidden-input" type="file" accept="image/png,image/jpeg,image/webp" onChange={chooseAsset("portrait")} />
      <input ref={projectInputRef} className="hidden-input" type="file" accept=".json,.zato,application/json" onChange={importProjectBundle} />

      {playing && <StoryPlayer project={project} startId={playing.startId} assets={assetImages} loadAssets={ensureAssets} onClose={() => setPlaying(null)} />}
    </main>
  );
}
