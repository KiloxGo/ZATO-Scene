import type { AssetKind, StoryProject } from "./model";
import { makeId } from "./model";

const DATABASE_NAME = "zato-story-studio";
const DATABASE_VERSION = 1;
const PROJECT_STORE = "projects";
const ASSET_STORE = "assets";

export type StoredAsset = {
  id: string;
  kind: AssetKind;
  name: string;
  mimeType: string;
  blob: Blob;
  createdAt: number;
  source?: {
    type: "original";
    group: string;
    assetId: string;
  };
};

export function isOriginalStoredAsset(asset: StoredAsset) {
  return asset.source?.type === "original" || asset.name.startsWith("[原作]");
}

export function isOriginalCgAsset(asset: StoredAsset | undefined) {
  return asset?.source?.group === "CG" || asset?.name.startsWith("[原作] CG -") || false;
}

function requestResult<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transactionDone(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(PROJECT_STORE)) {
        database.createObjectStore(PROJECT_STORE, { keyPath: "id" });
      }
      if (!database.objectStoreNames.contains(ASSET_STORE)) {
        const assets = database.createObjectStore(ASSET_STORE, { keyPath: "id" });
        assets.createIndex("kind", "kind");
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function loadProject() {
  const database = await openDatabase();
  const transaction = database.transaction(PROJECT_STORE, "readonly");
  const result = await requestResult(transaction.objectStore(PROJECT_STORE).get("active-project"));
  database.close();
  return result as StoryProject | undefined;
}

export async function saveProject(project: StoryProject) {
  const database = await openDatabase();
  const transaction = database.transaction(PROJECT_STORE, "readwrite");
  transaction.objectStore(PROJECT_STORE).put({ ...project, updatedAt: Date.now() });
  await transactionDone(transaction);
  database.close();
}

export async function saveAsset(blob: Blob, kind: AssetKind, name: string, source?: StoredAsset["source"]) {
  const asset: StoredAsset = {
    id: makeId("asset"),
    kind,
    name,
    mimeType: blob.type || "image/png",
    blob,
    createdAt: Date.now(),
    source,
  };
  const database = await openDatabase();
  const transaction = database.transaction(ASSET_STORE, "readwrite");
  transaction.objectStore(ASSET_STORE).put(asset);
  await transactionDone(transaction);
  database.close();
  return asset;
}

export async function loadAssets() {
  const database = await openDatabase();
  const transaction = database.transaction(ASSET_STORE, "readonly");
  const result = await requestResult(transaction.objectStore(ASSET_STORE).getAll());
  database.close();
  return result as StoredAsset[];
}

export async function saveStoredAssets(assets: StoredAsset[]) {
  const database = await openDatabase();
  const transaction = database.transaction(ASSET_STORE, "readwrite");
  const store = transaction.objectStore(ASSET_STORE);
  assets.forEach((asset) => store.put(asset));
  await transactionDone(transaction);
  database.close();
}

export async function deleteStoredAsset(id: string) {
  const database = await openDatabase();
  const transaction = database.transaction(ASSET_STORE, "readwrite");
  transaction.objectStore(ASSET_STORE).delete(id);
  await transactionDone(transaction);
  database.close();
}
