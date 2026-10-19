import { useState } from "react";
import type { AssetKind } from "../model";
import type { OriginalAsset } from "../originalAssets";
import { isOriginalStoredAsset } from "../storage";
import type { StoredAsset } from "../storage";

export function AssetFileActions({ label, asset, url, onChoose, onRemove }: {
  label: string; asset?: StoredAsset; url?: string; onChoose: () => void; onRemove?: () => void;
}) {
  return <div className="asset-file-row">
    <button className="line-button asset-file-button" onClick={onChoose}>
      <span className="asset-file-preview" aria-hidden="true">{asset && url && !asset.mimeType.startsWith("video/") ? <img src={url} alt="" /> : asset?.mimeType.startsWith("video/") ? "▶" : "＋"}</span>
      <span className="asset-file-copy"><span>{asset ? `更换${label}` : `选择${label}`}</span><small title={asset?.name}>{asset?.name || "从设备上传"}</small></span>
      <span aria-hidden="true">↗</span>
    </button>
    {asset && onRemove && <button className="asset-remove" aria-label={`移除当前${label}`} onClick={onRemove}>移除</button>}
  </div>;
}

export function AssetSources({ kind, assets, urls, selectedId, onSelect, originalAssets, onImport }: {
  kind: AssetKind; assets: StoredAsset[]; urls: ReadonlyMap<string, string>; selectedId?: string;
  onSelect: (id: string) => void; originalAssets: OriginalAsset[]; onImport: (asset: OriginalAsset) => Promise<void>;
}) {
  const [source, setSource] = useState("original");
  const count = assets.filter((asset) => asset.kind === kind && !isOriginalStoredAsset(asset)).length;
  return <div className="asset-sources">
    <div className="asset-source-tabs" role="group" aria-label="素材来源">
      <button type="button" aria-pressed={source === "original"} onClick={() => setSource("original")}>原作素材</button>
      <button type="button" aria-pressed={source === "local"} onClick={() => setSource("local")}>本地素材<span>{count}</span></button>
    </div>
    <div hidden={source !== "original"}><OriginalAssetShelf kind={kind} assets={originalAssets} onImport={onImport} /></div>
    <div hidden={source !== "local"}><AssetShelf kind={kind} assets={assets} urls={urls} selectedId={selectedId} onSelect={onSelect} /></div>
  </div>;
}

export function AssetShelf({ kind, assets, urls, selectedId, onSelect }: {
  kind: AssetKind; assets: StoredAsset[]; urls: ReadonlyMap<string, string>;
  selectedId?: string; onSelect: (id: string) => void;
}) {
  const choices = assets.filter((asset) => asset.kind === kind && !isOriginalStoredAsset(asset));
  if (choices.length === 0) return <p className="empty-assets">还没有可复用的本地素材</p>;
  return <div className={`asset-shelf kind-${kind}`}>{choices.map((asset) => <button key={asset.id} className={selectedId === asset.id ? "selected" : ""} title={asset.name} onClick={() => onSelect(asset.id)}>
    {asset.mimeType.startsWith("video/") ? <span className="video-thumbnail">视频</span> : <img src={urls.get(asset.id)} alt="" loading="lazy" />}
    <span>{asset.name}</span>
  </button>)}</div>;
}

export function OriginalAssetShelf({ kind, assets, onImport }: {
  kind: AssetKind; assets: OriginalAsset[]; onImport: (asset: OriginalAsset) => Promise<void>;
}) {
  const [group, setGroup] = useState("全部");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(24);
  const [importingId, setImportingId] = useState<string | null>(null);
  const choices = assets.filter((asset) => asset.kind === kind);
  const groups = ["全部", ...new Set(choices.map((asset) => asset.group))];
  const filtered = choices.filter((asset) => (group === "全部" || asset.group === group)
    && `${asset.group} ${asset.name}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  if (choices.length === 0) return <p className="empty-assets">原作素材目录暂未载入，请稍后重试</p>;
  return <div className="original-library">
    <div className="asset-filters"><select value={group} onChange={(event) => { setGroup(event.target.value); setLimit(24); }} aria-label="素材分类">{groups.map((item) => <option key={item}>{item}</option>)}</select>
      <input type="search" aria-label="搜索原作素材" placeholder="按名称或角色搜索" value={query} onChange={(event) => { setQuery(event.target.value); setLimit(24); }} /></div>
    <div className={`asset-shelf original-shelf kind-${kind}`}>{filtered.slice(0, limit).map((asset) => <button key={asset.id} title={`${asset.group} / ${asset.name}`} disabled={importingId !== null} onClick={async () => { setImportingId(asset.id); try { await onImport(asset); } finally { setImportingId(null); } }}>
      <img src={asset.url} loading="lazy" alt="" /><span>{importingId === asset.id ? "导入中…" : asset.name}</span>
    </button>)}</div>
    <div className="asset-results"><span>{filtered.length === 0 ? "没有匹配的素材" : `已显示 ${Math.min(limit, filtered.length)} / ${filtered.length} 项`}</span>{limit < filtered.length && <button onClick={() => setLimit((current) => current + 24)}>加载更多 ↓</button>}</div>
  </div>;
}
