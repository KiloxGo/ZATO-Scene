import type { AssetKind } from "./model";

export type OriginalAsset = {
  id: string;
  kind: AssetKind;
  group: string;
  name: string;
  url: string;
};

type OriginalAssetManifest = {
  version: 1;
  assets: OriginalAsset[];
};

let manifestPromise: Promise<OriginalAsset[]> | undefined;

export function loadOriginalAssets() {
  manifestPromise ??= fetch("/original-assets/manifest.json")
    .then((response) => {
      if (!response.ok) throw new Error("无法读取原作素材目录");
      return response.json() as Promise<OriginalAssetManifest>;
    })
    .then((manifest) => manifest.assets)
    .catch((error) => { manifestPromise = undefined; throw error; });
  return manifestPromise;
}
