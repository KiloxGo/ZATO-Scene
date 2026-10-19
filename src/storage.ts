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
    transaction.onerror = (event) => reject((event.target as IDBRequest)?.error ?? transaction.error ?? new Error("本地存储写入失败"));
    transaction.onabort = () => reject(transaction.error ?? new Error("本地存储写入已中止"));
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
  try {
    return await requestResult(database.transaction(PROJECT_STORE, "readonly").objectStore(PROJECT_STORE).get("active-project")) as StoryProject | undefined;
  } finally { database.close(); }
}

// Writes are ordered, and imports commit the project and assets atomically.
let writeQueue: Promise<unknown> = Promise.resolve();
let useBinaryAssets = false;
type AssetRecord = Omit<StoredAsset, "blob"> & { blob: Blob | ArrayBuffer };

function enqueueWrite(operation: () => Promise<void>) {
  const next = writeQueue.catch(() => undefined).then(operation);
  writeQueue = next;
  return next;
}

async function writeRecords(assets: StoredAsset[], project?: StoryProject) {
  const commit = async (binary: boolean) => {
    // Complete asynchronous conversion before opening the transaction (Safari
    // can close an idle transaction while Blob.arrayBuffer() is pending).
    const records: AssetRecord[] = await Promise.all(assets.map(async (asset) => ({
      ...asset, blob: binary ? await asset.blob.arrayBuffer() : asset.blob,
    })));
    const database = await openDatabase();
    try {
      const transaction = database.transaction(project ? [PROJECT_STORE, ASSET_STORE] : [ASSET_STORE], "readwrite");
      if (project) transaction.objectStore(PROJECT_STORE).put({ ...project, updatedAt: Date.now() });
      records.forEach((record) => transaction.objectStore(ASSET_STORE).put(record));
      await transactionDone(transaction);
    } finally { database.close(); }
  };
  const binary = useBinaryAssets || Boolean(project && assets.length);
  try { await commit(binary); }
  catch (error) {
    // Some WebKit storage contexts cannot prepare Blob data. ArrayBuffer is a
    // lossless fallback; quota/permission errors still propagate to the editor.
    if (!binary && assets.length && error instanceof DOMException && ["UnknownError", "DataCloneError"].includes(error.name)) {
      useBinaryAssets = true;
      await commit(true);
    } else throw error;
  }
}

export function saveProject(project: StoryProject) {
  return saveProjectWithAssets(project, []);
}

export function saveProjectWithAssets(project: StoryProject, assets: StoredAsset[]) {
  return enqueueWrite(() => writeRecords(assets, project));
}

export async function saveAsset(blob: Blob, kind: AssetKind, name: string, source?: StoredAsset["source"]) {
  const asset: StoredAsset = {
    id: makeId("asset"), kind, name, mimeType: blob.type || "image/png", blob, createdAt: Date.now(), source,
  };
  await saveStoredAssets([asset]);
  return asset;
}

export async function loadAssets() {
  const database = await openDatabase();
  try {
    const records = await requestResult(database.transaction(ASSET_STORE, "readonly").objectStore(ASSET_STORE).getAll()) as AssetRecord[];
    return records.map((record): StoredAsset => ({ ...record,
      blob: record.blob instanceof Blob ? record.blob : new Blob([record.blob], { type: record.mimeType }),
    }));
  } finally { database.close(); }
}

export function saveStoredAssets(assets: StoredAsset[]) {
  return enqueueWrite(() => writeRecords(assets));
}

export function deleteStoredAsset(id: string) {
  return enqueueWrite(async () => {
    const database = await openDatabase();
    try {
      const transaction = database.transaction(ASSET_STORE, "readwrite");
      transaction.objectStore(ASSET_STORE).delete(id);
      await transactionDone(transaction);
    } finally { database.close(); }
  });
}
