import type { PaletteName } from "./palettes";

export const STAGE = { width: 1280, height: 720 } as const;
export const PLAYBACK_SCALE = 2;
export const BG_FRAME = { x: 150, y: 91, width: 980, height: 406 } as const;
export const EPISODE_STORAGE_KEY = "signal-archive-v11-episode";

export type Mode = "episode" | "dialogue";
export type AssetKind = "background" | "sprite" | "portrait";
export type AssetElement = HTMLImageElement | HTMLVideoElement;
export type AssetMap = ReadonlyMap<string, AssetElement>;

export function isDynamicAsset(element: AssetElement | undefined) {
  return element instanceof HTMLVideoElement || element?.dataset.mimeType === "image/gif";
}

export function assetElementSize(element: AssetElement) {
  return element instanceof HTMLVideoElement
    ? { width: element.videoWidth, height: element.videoHeight }
    : { width: element.naturalWidth, height: element.naturalHeight };
}

export type ProcessingSettings = {
  palette: PaletteName;
  treatment: "original" | "processed";
  exposure: number;
  contrast: number;
  threshold: number;
  grain: number;
  edge: number;
  blur: number;
  zoom: number;
  cropX: number;
  cropY: number;
};

export type ToggleComponent = { enabled: boolean };

export type BackgroundComponent = ToggleComponent & {
  assetId?: string;
  layout: "framed" | "fullscreen";
  processing: ProcessingSettings;
};

export type DateComponent = ToggleComponent & {
  text: string;
  x: number;
  y: number;
};

export type SpritePosition = "left" | "center" | "right";

export type SpriteInstance = {
  id: string;
  label: string;
  assetId?: string;
  position: SpritePosition;
  scale: number;
  offsetX: number;
  offsetY: number;
  flipX: boolean;
  visible: boolean;
};

export type SpritesComponent = ToggleComponent & {
  items: SpriteInstance[];
};

export type PortraitComponent = ToggleComponent & {
  assetId?: string;
  position: "bottom-left" | "bottom-right";
  size: number;
};

export type NameplateComponent = ToggleComponent & {
  text: string;
};

export type DialogueComponent = ToggleComponent & {
  text: string;
  size: number;
  y: number;
  charactersPerSecond: number;
};

export type SnowComponent = ToggleComponent & {
  density: number;
  speed: number;
  size: number;
  drift: number;
  color: string;
};

export type Scene = {
  id: string;
  label: string;
  entryType: "scene" | "episode";
  episode?: EpisodeState;
  background: BackgroundComponent;
  date: DateComponent;
  sprites: SpritesComponent;
  portrait: PortraitComponent;
  nameplate: NameplateComponent;
  dialogue: DialogueComponent;
  menu: ToggleComponent;
  snow: SnowComponent;
};

export type SceneComponentKey = "background" | "date" | "sprites" | "portrait" | "nameplate" | "dialogue" | "menu" | "snow";

export type StoryProject = {
  version: 1;
  id: "active-project";
  title: string;
  updatedAt: number;
  scenes: Scene[];
  workspace?: {
    draftScene: Scene;
    episode: EpisodeState;
    activeSceneId: string;
    mode: Mode;
  };
};

export type EpisodeState = {
  episode: string;
  title: string;
  titleSize: number;
  tracking: number;
  distress: number;
  slices: number;
};

export const DEFAULT_EPISODE: EpisodeState = {
  episode: "2",
  title: "MARINA",
  titleSize: 230,
  tracking: 0,
  distress: 20,
  slices: 46,
};

export function makeId(prefix = "item") {
  const random = typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `${prefix}-${random}`;
}

export function createSpriteInstance(index = 1, position: SpritePosition = "center"): SpriteInstance {
  return {
    id: makeId("sprite"),
    label: `立绘 ${index}`,
    position,
    scale: 100,
    offsetX: 0,
    offsetY: 0,
    flipX: false,
    visible: true,
  };
}

export function createScene(index = 1): Scene {
  return {
    id: makeId("scene"),
    label: `场景 ${index}`,
    entryType: "scene",
    background: {
      enabled: true,
      layout: "framed",
      processing: {
        palette: "ultraviolet",
        treatment: "original",
        exposure: 16,
        contrast: 78,
        threshold: 62,
        grain: 72,
        edge: 58,
        blur: 0,
        zoom: 100,
        cropX: 50,
        cropY: 50,
      },
    },
    date: { enabled: true, text: "十二月 三十一日", x: 150, y: 66 },
    sprites: { enabled: false, items: [] },
    portrait: { enabled: false, position: "bottom-right", size: 170 },
    nameplate: { enabled: false, text: "阿莎雅" },
    dialogue: {
      enabled: true,
      text: "离得越远，那些微小的波动就越显得微不足道。一旦升得足够高，你的肉眼便再也无法分辨它们。",
      size: 24,
      y: 520,
      charactersPerSecond: 28,
    },
    menu: { enabled: true },
    snow: { enabled: false, density: 36, speed: 35, size: 5, drift: 24, color: "#ffffff" },
  };
}

export function createEpisodeEntry(episode: EpisodeState, index = 1): Scene {
  const entry = createScene(index);
  return {
    ...entry,
    id: makeId("episode"),
    entryType: "episode",
    episode: { ...episode },
    label: `[EP ${episode.episode || "?"}] ${episode.title || "未命名章节"}`,
    background: { ...entry.background, enabled: false },
    date: { ...entry.date, enabled: false },
    dialogue: { ...entry.dialogue, enabled: false },
    menu: { enabled: false },
  };
}

export function createProject(): StoryProject {
  return {
    version: 1,
    id: "active-project",
    title: "未命名作品",
    updatedAt: Date.now(),
    scenes: [],
  };
}

export function normalizeScene(scene: Partial<Scene> | null | undefined, index = 1): Scene {
  const defaults = createScene(index);
  const source = (scene ?? {}) as Partial<Scene> & {
    sprite?: Partial<Omit<SpriteInstance, "id" | "label" | "visible"> & ToggleComponent>;
  };
  const legacySprite = source.sprite;
  const sourceItems = Array.isArray(source.sprites?.items) ? source.sprites.items : [];
  const spriteItems = sourceItems.length > 0
    ? sourceItems.map((item, spriteIndex) => ({
        ...createSpriteInstance(spriteIndex + 1),
        ...item,
        id: item.id || makeId("sprite"),
        label: item.label || `立绘 ${spriteIndex + 1}`,
        visible: item.visible !== false,
      }))
    : legacySprite?.assetId || legacySprite?.enabled
      ? [{
          ...createSpriteInstance(1),
          ...legacySprite,
          id: makeId("sprite"),
          label: "立绘 1",
          visible: true,
        }]
      : [];
  return {
    id: source.id ?? defaults.id,
    label: source.label ?? defaults.label,
    entryType: source.entryType === "episode" ? "episode" : "scene",
    episode: source.entryType === "episode" ? { ...DEFAULT_EPISODE, ...source.episode } : undefined,
    background: {
      ...defaults.background,
      ...source.background,
      processing: { ...defaults.background.processing, ...source.background?.processing },
    },
    date: { ...defaults.date, ...source.date },
    sprites: {
      ...defaults.sprites,
      ...source.sprites,
      enabled: source.sprites?.enabled ?? legacySprite?.enabled ?? defaults.sprites.enabled,
      items: spriteItems,
    },
    portrait: { ...defaults.portrait, ...source.portrait },
    nameplate: { ...defaults.nameplate, ...source.nameplate },
    dialogue: { ...defaults.dialogue, ...source.dialogue },
    menu: { ...defaults.menu, ...source.menu },
    snow: { ...defaults.snow, ...source.snow },
  };
}

export function setComponentEnabled(scene: Scene, component: SceneComponentKey, enabled: boolean): Scene {
  const normalized = normalizeScene(scene);
  return {
    ...normalized,
    [component]: {
      ...normalized[component],
      enabled,
    },
  };
}

export function normalizeProject(project: StoryProject): StoryProject {
  const defaults = createProject();
  const scenes = Array.isArray(project?.scenes) && project.scenes.length > 0
    ? project.scenes.map((scene, index) => normalizeScene(scene, index + 1))
    : defaults.scenes;
  return {
    version: 1,
    id: "active-project",
    title: project?.title ?? defaults.title,
    updatedAt: project?.updatedAt ?? defaults.updatedAt,
    scenes,
    workspace: project?.workspace ? {
      draftScene: normalizeScene(project.workspace.draftScene),
      episode: { ...DEFAULT_EPISODE, ...project.workspace.episode },
      activeSceneId: project.workspace.activeSceneId,
      mode: project.workspace.mode === "dialogue" ? "dialogue" : "episode",
    } : undefined,
  };
}

export function cloneScene(scene: Scene, index: number): Scene {
  const cloned = structuredClone(scene);
  return {
    ...cloned,
    id: makeId("scene"),
    label: `${scene.label || `场景 ${index}`} 副本`,
    sprites: {
      ...cloned.sprites,
      items: cloned.sprites.items.map((sprite) => ({ ...sprite, id: makeId("sprite") })),
    },
  };
}
