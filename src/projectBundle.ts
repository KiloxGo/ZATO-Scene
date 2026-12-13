import type { StoryProject } from "./model";
import { createScene, createSpriteInstance, DEFAULT_EPISODE, normalizeProject } from "./model";
import { PALETTES } from "./palettes";
import type { StoredAsset } from "./storage";

const FORMAT = "zato-story-project";

type SerializedAsset = Omit<StoredAsset, "blob"> & { dataUrl: string };

export type ProjectBundle = {
  format: typeof FORMAT;
  version: 1;
  exportedAt: number;
  project: StoryProject;
  assets: SerializedAsset[];
};

export function blobToDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function dataUrlToBlob(dataUrl: string) {
  const separator = dataUrl.indexOf(",");
  if (separator < 0) throw new Error("素材数据格式错误");
  const metadata = dataUrl.slice(0, separator);
  const mimeType = metadata.match(/^data:([^;]+)/)?.[1] ?? "application/octet-stream";
  const encoded = dataUrl.slice(separator + 1);
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new Blob([bytes], { type: mimeType });
}

export function referencedAssetIds(project: StoryProject) {
  const ids = new Set<string>();
  [...project.scenes, ...(project.workspace?.draftScene ? [project.workspace.draftScene] : [])].forEach((scene) => {
    if (scene.background.assetId) ids.add(scene.background.assetId);
    scene.sprites.items.forEach((sprite) => {
      if (sprite.assetId) ids.add(sprite.assetId);
    });
    if (scene.portrait.assetId) ids.add(scene.portrait.assetId);
    scene.lines.forEach((line) => Object.values(line.looks).forEach((id) => { if (id) ids.add(id); }));
  });
  return ids;
}

export async function serializeProject(project: StoryProject, assets: StoredAsset[]) {
  const referenced = referencedAssetIds(project);
  const available = new Set(assets.map((asset) => asset.id));
  if ([...referenced].some((id) => !available.has(id))) throw new Error("作品中有缺失的素材，请更换或移除后再导出工程。");
  const serializedAssets = await Promise.all(
    assets
      .filter((asset) => referenced.has(asset.id))
      .map(async ({ blob, ...asset }) => ({ ...asset, dataUrl: await blobToDataUrl(blob) })),
  );
  const bundle: ProjectBundle = {
    format: FORMAT,
    version: 1,
    exportedAt: Date.now(),
    project: { ...project, updatedAt: Date.now() },
    assets: serializedAssets,
  };
  return JSON.stringify(bundle);
}

export function parseProjectBundle(source: string) {
  const bundle = JSON.parse(source) as ProjectBundle;
  if (bundle?.format !== FORMAT || bundle.version !== 1 || !Array.isArray(bundle.project?.scenes) || !Array.isArray(bundle.assets)) {
    throw new Error("这不是有效的 ZATO 作品工程");
  }
  validateFields(bundle.project, { title: "", updatedAt: 0 }, "作品");
  for (const scene of bundle.project.scenes) validateScene(scene);
  if (bundle.project.workspace) {
    const { draftScene, episode } = bundle.project.workspace;
    if (draftScene) validateScene(draftScene);
    if (episode) validateEpisode(episode);
  }
  const ids = new Set<string>();
  bundle.assets.forEach((asset) => {
    if (!asset || typeof asset.id !== "string" || typeof asset.name !== "string" || typeof asset.dataUrl !== "string"
      || !/^data:(image\/|video\/)[^;,]+;base64,/.test(asset.dataUrl)
      || !["background", "sprite", "portrait"].includes(asset.kind) || typeof asset.mimeType !== "string" || ids.has(asset.id)) {
      throw new Error("工程素材数据无效或重复");
    }
    ids.add(asset.id);
  });
  const project = normalizeProject(bundle.project);
  if (new Set(project.scenes.map((scene) => scene.id)).size !== project.scenes.length) throw new Error("工程包含重复的场景编号");
  for (const id of referencedAssetIds(project)) {
    if (!ids.has(id)) throw new Error("工程缺少被引用的素材，请重新导出完整工程。");
  }
  const assets: StoredAsset[] = bundle.assets.map(({ dataUrl, ...asset }) => ({
    ...asset,
    blob: dataUrlToBlob(dataUrl),
  }));
  return { project, assets };
}

function validateFields(value: unknown, template: object, label: string) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${label}格式错误`);
  for (const [key, example] of Object.entries(template)) {
    const field = (value as Record<string, unknown>)[key];
    if (field === undefined) continue;
    if (Array.isArray(example)) { if (!Array.isArray(field)) throw new Error(`${label}的${key}格式错误`); }
    else if (example && typeof example === "object") validateFields(field, example, label);
    else if (typeof field !== typeof example || (typeof field === "number" && !Number.isFinite(field))) throw new Error(`${label}的${key}格式错误`);
  }
}

function validateScene(scene: unknown) {
  validateFields(scene, createScene(), "场景");
  const value = scene as ReturnType<typeof createScene>;
  if (value.sprites?.items) value.sprites.items.forEach((sprite) => validateFields(sprite, createSpriteInstance(), "立绘"));
  if (value.lines) value.lines.forEach((line) => {
    validateFields(line, { id: "", speaker: "", text: "", pause: 0, auto: false, looks: {} }, "台词");
    range(line.pause, 0, 10, "台词停顿");
    if (Object.values(line.looks ?? {}).some((id) => id !== null && typeof id !== "string")) throw new Error("台词的表情格式错误");
  });
  if (value.dialogue) range(value.dialogue.pause, 0, 10, "台词停顿");
  if (value.episode) validateEpisode(value.episode);
  if (value.snow) range(value.snow.density, 0, 100, "飘雪密度");
  if (value.background?.processing?.palette && !Object.hasOwn(PALETTES, value.background.processing.palette)) throw new Error("工程色彩预设无效");
}

function range(value: number | undefined, min: number, max: number, label: string) {
  if (value !== undefined && (value < min || value > max)) throw new Error(`${label}超出有效范围`);
}

function validateEpisode(value: unknown) {
  validateFields(value, DEFAULT_EPISODE, "章节");
  const episode = value as typeof DEFAULT_EPISODE;
  range(episode.titleSize, 54, 500, "章节字号");
  range(episode.distress, 0, 100, "油墨磨损");
  range(episode.slices, 0, 100, "水平错片");
}
