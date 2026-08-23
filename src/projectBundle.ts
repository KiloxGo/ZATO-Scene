import type { StoryProject } from "./model";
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
  project.scenes.forEach((scene) => {
    if (scene.background.assetId) ids.add(scene.background.assetId);
    scene.sprites.items.forEach((sprite) => {
      if (sprite.assetId) ids.add(sprite.assetId);
    });
    if (scene.portrait.assetId) ids.add(scene.portrait.assetId);
  });
  return ids;
}

export async function serializeProject(project: StoryProject, assets: StoredAsset[]) {
  const referenced = referencedAssetIds(project);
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
  if (bundle.format !== FORMAT || bundle.version !== 1 || !Array.isArray(bundle.project?.scenes)) {
    throw new Error("这不是有效的 ZATO 作品工程");
  }
  const assets: StoredAsset[] = bundle.assets.map(({ dataUrl, ...asset }) => ({
    ...asset,
    blob: dataUrlToBlob(dataUrl),
  }));
  return { project: bundle.project, assets };
}
