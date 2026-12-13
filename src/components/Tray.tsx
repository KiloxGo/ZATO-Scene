import { useState } from "react";
import type { ReactNode, WheelEvent } from "react";
import { byEverydayFace, describeFigure, featuredPlaces, placeName } from "../catalog";
import { DEFAULT_EPISODE } from "../model";
import type { AssetKind, EpisodeState, ProcessingSettings, Scene, SpriteInstance } from "../model";
import type { OriginalAsset } from "../originalAssets";
import { PALETTES } from "../palettes";
import type { PaletteName } from "../palettes";
import { CAST, PORTRAIT_LOOK, getLines, setLines } from "../script";
import { isOriginalCgAsset, isOriginalStoredAsset } from "../storage";
import type { StoredAsset } from "../storage";
import { Segmented, Slider } from "./EditorControls";

/** "background", "dialogue", "date", "snow", "portrait", "name", "people" (who is here), a sprite id, or nothing. */
export type Selection = string | null;
/** An original asset, a stored asset id, null to leave the stage, or undefined to keep the previous look. */
export type Choice = OriginalAsset | string | null | undefined;

const LOCAL = "本地素材";
const ORIGINAL_SWATCH = ["#171717", "#57473c", "#8f8d7d", "#a77c6e", "#e0d7c2"];

export type TrayActions = {
  select: (key: Selection) => void;
  edit: (update: (scene: Scene) => Scene, discrete?: boolean) => void;
  /** Text settings belong to the whole work unless the writer says otherwise. */
  editAll: (update: (scene: Scene) => Scene, discrete?: boolean) => void;
  chooseBackground: (choice: OriginalAsset | string) => Promise<void>;
  chooseLook: (key: string, choice: Choice) => Promise<void>;
  addPerson: (choice: OriginalAsset | string, fromLine: boolean) => Promise<void>;
  removePerson: (spriteId: string) => void;
  upload: (kind: AssetKind, fromLine?: boolean) => void;
  openLibrary: () => void;
  enlarge: () => void;
  moveEntry: (direction: -1 | 1) => void;
  duplicateEntry: () => void;
  deleteEntry: () => void;
};

type Props = {
  scene: Scene; shown: Scene; line: number; number: number; position: { first: boolean; last: boolean };
  selection: Selection; scenes: Scene[];
  assets: StoredAsset[]; urls: ReadonlyMap<string, string>; originalAssets: OriginalAsset[];
  actions: TrayActions;
};

function Head({ title, note, children }: { title?: string; note?: string; children?: ReactNode }) {
  return <header className="tray-head">{title && <h2>{title}</h2>}{note && <p>{note}</p>}<div className="tray-actions">{children}</div></header>;
}

/** Something this scene does not have yet, one press away. */
function Off({ note, label, text, onClick }: { note: string; label: string; text: string; onClick: () => void }) {
  return <><Head note={note} /><Strip label={label}><Card kind="add" label={label} text={text} onClick={onClick} /></Strip></>;
}

// A mouse wheel only turns one way; let it walk along the strip.
const onWheel = (event: WheelEvent<HTMLElement>) => { if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) event.currentTarget.scrollLeft += event.deltaY; };
const Strip = ({ label, children }: { label: string; children: ReactNode }) => <div className="tray-strip" role="group" aria-label={label} onWheel={onWheel}>{children}</div>;

function Card({ kind, image, label, text, pressed, dim, disabled, title, onClick }: {
  kind: "face" | "view" | "view is-original" | "plain" | "add"; image?: string; label: string; text?: ReactNode;
  pressed?: boolean; dim?: boolean; disabled?: boolean; title?: string; onClick: () => void;
}) {
  return <button type="button" className={`tray-card is-${kind} ${dim ? "is-dim" : ""}`} aria-label={label} title={title ?? label} aria-pressed={pressed} disabled={disabled} onClick={onClick}>
    {image && <img src={image} alt="" loading="lazy" />}{text && <span>{text}</span>}</button>;
}

function Looks({ kind, lookKey, label, currentId, line, changed, assets, urls, originalAssets, onChoose, onPortrait, children }: {
  kind: AssetKind; lookKey: string; label: string; currentId?: string; line: number; changed: boolean;
  assets: StoredAsset[]; urls: ReadonlyMap<string, string>; originalAssets: OriginalAsset[];
  onChoose: (key: string, choice: Choice) => Promise<void>; onPortrait?: () => void; children: ReactNode;
}) {
  const [picked, setPicked] = useState("");
  const [busy, setBusy] = useState(false);
  const current = assets.find((asset) => asset.id === currentId);
  const originals = originalAssets.filter((asset) => asset.kind === kind);
  const locals = assets.filter((asset) => asset.kind === kind && !isOriginalStoredAsset(asset));
  const groups = [...new Set(originals.map((asset) => asset.group)), ...(locals.length ? [LOCAL] : [])];
  const known = current && (current.source ? originals.find((asset) => asset.id === current.source!.assetId)?.group : LOCAL);
  const group = picked || known || groups.find((name) => describeFigure(name).person === label) || groups[0] || "";
  // Asya is drawn once in full; her faces are portraits, as in the game.
  const faces = onPortrait ? originalAssets.filter((asset) => asset.kind === "portrait" && asset.group === `${describeFigure(group).person}头像`).length : 0;
  const choose = async (choice: Choice) => { setBusy(true); try { await onChoose(lookKey, choice); } finally { setBusy(false); } };
  return <>
    <Head title={kind === "sprite" ? label : undefined} note={line === 0 ? "从这一幕开头起" : `从第 ${line + 1} 句起，之前不变`}>
      {groups.length > 1 && <select aria-label="人物与服装" value={group} onChange={(event) => setPicked(event.target.value)}>{groups.map((name) => <option key={name} value={name}>{describeFigure(name).label}</option>)}</select>}
      {currentId && <button type="button" disabled={busy} title={line === 0 ? "这一幕开头不在场" : "从这一句起不在画面上"} onClick={() => choose(null)}>离场</button>}
      {children}
    </Head>
    <Strip label={`${label}的表情`}>
      {line > 0 && <Card kind="plain" label="沿用上一句" text="沿用上一句" pressed={!changed} disabled={busy} onClick={() => void choose(undefined)} />}
      {group === LOCAL
        ? locals.map((asset) => <Card key={asset.id} kind="plain" image={urls.get(asset.id)} label={asset.name} pressed={asset.id === currentId} disabled={busy} onClick={() => void choose(asset.id)} />)
        : originals.filter((asset) => asset.group === group).sort(byEverydayFace).map((asset) => <Card key={asset.id} kind={kind === "sprite" ? "face" : "plain"} image={asset.url} label={asset.name}
            pressed={current?.source?.assetId === asset.id} disabled={busy} onClick={() => void choose(asset)} />)}
      {faces > 0 && <Card kind="add" label="去头像里选表情" text={<>头像里有<br />{faces} 种表情 →</>} onClick={onPortrait!} />}
    </Strip>
  </>;
}

function People({ scene, line, assets, urls, originalAssets, actions }: Props) {
  const [fromLine, setFromLine] = useState(false);
  const [busy, setBusy] = useState(false);
  const groups = [...new Set(originalAssets.filter((asset) => asset.kind === "sprite").map((asset) => asset.group))];
  const speaking = new Set([scene.nameplate.enabled ? scene.nameplate.text : "", ...scene.lines.map((item) => item.speaker)]);
  const present = new Set(scene.sprites.items.map((sprite) => sprite.label));
  // Whoever speaks here but has not been put on stage is the likeliest choice.
  const rank = (group: string) => { const { person } = describeFigure(group); return present.has(person) ? 2 : speaking.has(person) ? 0 : 1; };
  const add = async (choice: OriginalAsset | string) => { setBusy(true); try { await actions.addPerson(choice, fromLine); } finally { setBusy(false); } };
  return <>
    <Head>
      {line > 0 && <Segmented value={fromLine ? "line" : "scene"} options={[{ value: "scene", label: "整幕都在" }, { value: "line", label: `第 ${line + 1} 句入场` }]} onChange={(value) => setFromLine(value === "line")} />}
      <button type="button" onClick={() => actions.upload("sprite", fromLine)}>用自己的图</button>
    </Head>
    <Strip label="选择人物">
      {scene.sprites.items.map((sprite) => {
        const { assetId } = sprite;
        const asset = assets.find((item) => item.id === (assetId ?? scene.lines.map((entry) => entry.looks[sprite.id]).find(Boolean)));
        return <Card key={sprite.id} kind={asset && !asset.source ? "plain" : "face"} image={asset && urls.get(asset.id)} label={`调整${sprite.label}`} text={<>{sprite.label}<small>已在这一幕</small></>} onClick={() => actions.select(sprite.id)} />;
      })}
      {groups.sort((a, b) => rank(a) - rank(b)).map((group) => {
        const face = originalAssets.filter((asset) => asset.kind === "sprite" && asset.group === group).sort(byEverydayFace)[0];
        const { person, label } = describeFigure(group);
        const outfit = label.slice(person.length + 3);
        return <Card key={group} kind="face" image={face.url} label={label} text={<>{person}{outfit && <small>{outfit}</small>}</>} disabled={busy} onClick={() => void add(face)} />;
      })}
      {assets.filter((asset) => asset.kind === "sprite" && !isOriginalStoredAsset(asset)).map((asset) => <Card key={asset.id} kind="plain" image={urls.get(asset.id)} label={asset.name} text={asset.name} disabled={busy} onClick={() => void add(asset.id)} />)}
    </Strip>
  </>;
}

function Figure({ sprite, ...props }: Props & { sprite: SpriteInstance }) {
  const { scene, line, actions } = props;
  const [fine, setFine] = useState(false);
  const base = scene.sprites.items.find((item) => item.id === sprite.id)!;
  const index = scene.sprites.items.indexOf(base);
  const patch = (change: Partial<SpriteInstance>, discrete = false) => actions.edit((current) => ({ ...current, sprites: { ...current.sprites,
    items: current.sprites.items.map((item) => item.id === sprite.id ? { ...item, ...change } : item) } }), discrete);
  const layer = (direction: -1 | 1) => actions.edit((current) => {
    const items = [...current.sprites.items];
    [items[index], items[index + direction]] = [items[index + direction], items[index]];
    return { ...current, sprites: { ...current.sprites, items } };
  }, true);
  // Turning the whole group back on must not bring back people nobody asked for.
  const reveal = () => actions.edit((current) => ({ ...current, sprites: { enabled: true, items: current.sprites.items.map((item) =>
    item.id === sprite.id ? { ...item, visible: true } : current.sprites.enabled ? item : { ...item, visible: false }) } }), true);

  if (!scene.sprites.enabled || !base.visible) return <>
    <Head title={base.label} note="现在是隐藏的"><button type="button" onClick={() => actions.removePerson(sprite.id)}>删除</button></Head>
    <Strip label={base.label}><Card kind="add" label="重新显示" text="重新显示" onClick={reveal} /></Strip>
  </>;
  if (fine) return <>
    <Head title={base.label} note="整幕有效，也可以直接在画面上拖">
      <button type="button" disabled={index === 0} onClick={() => layer(-1)}>往后站</button>
      <button type="button" disabled={index === scene.sprites.items.length - 1} onClick={() => layer(1)}>往前站</button>
      <button type="button" onClick={() => patch({ visible: false }, true)}>隐藏</button>
      <button type="button" onClick={() => setFine(false)}>回到表情</button>
    </Head>
    <div className="tray-grid">
      <label className="tray-field"><span>名字</span><input value={base.label} onChange={(event) => patch({ label: event.target.value })} /></label>
      <div className="tray-choice"><span>站位</span><Segmented value={base.position} options={[{ value: "left", label: "左" }, { value: "center", label: "中" }, { value: "right", label: "右" }]} onChange={(position) => patch({ position, offsetX: 0 }, true)} /></div>
      <Slider label="缩放" value={base.scale} defaultValue={100} min={40} max={160} suffix="%" onChange={(scale) => patch({ scale })} />
      <Slider label="左右" value={base.offsetX} defaultValue={0} min={-500} max={500} suffix=" px" onChange={(offsetX) => patch({ offsetX })} />
      <Slider label="上下" value={base.offsetY} defaultValue={0} min={-300} max={300} suffix=" px" onChange={(offsetY) => patch({ offsetY })} />
    </div>
  </>;
  return <Looks {...props} kind="sprite" lookKey={sprite.id} label={base.label} currentId={sprite.assetId}
    changed={line > 0 && sprite.id in (scene.lines[line - 1]?.looks ?? {})} onChoose={actions.chooseLook} onPortrait={() => actions.select("portrait")}>
    <button type="button" aria-pressed={base.flipX} onClick={() => patch({ flipX: !base.flipX }, true)}>翻转</button>
    <button type="button" onClick={() => setFine(true)}>微调</button>
    <button type="button" onClick={() => actions.upload("sprite")}>用自己的图</button>
    <button type="button" onClick={() => actions.removePerson(sprite.id)}>删除</button>
  </Looks>;
}

function Background({ scene, scenes, assets, urls, originalAssets, actions }: Props) {
  const [view, setView] = useState<"places" | "tone" | "fine">("places");
  const [busy, setBusy] = useState(false);
  const { processing, layout, assetId } = scene.background;
  const asset = assets.find((item) => item.id === assetId);
  const fixed = asset?.mimeType === "image/gif" || asset?.mimeType.startsWith("video/") ? "动态背景保留原始画面，不改色调"
    : isOriginalCgAsset(asset) ? "原作 CG 保留原图，不改色调" : "";
  const patch = (change: Partial<ProcessingSettings>, discrete = false) => actions.edit((current) => ({ ...current,
    background: { ...current.background, processing: { ...current.background.processing, ...change } } }), discrete);
  const choose = async (choice: OriginalAsset | string) => { setBusy(true); try { await actions.chooseBackground(choice); } finally { setBusy(false); } };
  const { tuning } = PALETTES[processing.palette];
  const processed = processing.treatment === "processed" && !fixed;
  // Places already in this work come first: stories return to them.
  // The order is settled on opening, so a chosen card stays under the pointer.
  const [usedIds] = useState(() => [...new Set(scenes.map((entry) => entry.background.assetId))]);
  const used = usedIds.flatMap((id) => assets.find((item) => item.id === id) ?? []);
  const places = featuredPlaces(originalAssets).filter((item) => !used.some((stored) => stored.source?.assetId === item.id));
  const extra = assets.filter((item) => item.kind === "background" && !used.includes(item)
    && (!isOriginalStoredAsset(item) || item.id === assetId && !places.some((place) => place.id === item.source?.assetId)));
  const own = [...used, ...extra];
  return <>
    <Head note={view === "tone" && fixed ? fixed : "整幕都用它"}>
      {view === "places" ? <>
        <button type="button" onClick={() => actions.upload("background")}>用自己的图</button>
        <button type="button" onClick={actions.openLibrary}>全部背景</button>
      </> : <button type="button" onClick={() => setView("places")}>换地方</button>}
      <button type="button" aria-pressed={view === "tone"} disabled={!assetId} onClick={() => setView("tone")}>色调</button>
      <button type="button" aria-pressed={view === "fine"} disabled={!assetId} onClick={() => setView("fine")}>微调</button>
    </Head>
    {view === "places" && <Strip label="选择背景">
      {own.map((item) => <Card key={item.id} kind="view" image={item.mimeType.startsWith("video/") ? undefined : urls.get(item.id)} label={placeName(item.name)} text={placeName(item.name)}
        pressed={item.id === assetId} disabled={busy} onClick={() => void choose(item.id)} />)}
      {places.map((item) => <Card key={item.id} kind="view is-original" image={item.url} label={placeName(item.name)} text={placeName(item.name)}
        pressed={asset?.source?.assetId === item.id} disabled={busy} onClick={() => void choose(item)} />)}
    </Strip>}
    {view === "tone" && !fixed && <Strip label="选择色调">
      <button type="button" className="tray-card is-tone" aria-pressed={!processed} onClick={() => patch({ treatment: "original" }, true)}>
        <i>{ORIGINAL_SWATCH.map((color) => <b key={color} style={{ background: color }} />)}</i>原图</button>
      {(Object.keys(PALETTES) as PaletteName[]).map((key) => <button key={key} type="button" className="tray-card is-tone" aria-pressed={processed && processing.palette === key}
        onClick={() => patch({ palette: key, treatment: "processed", ...PALETTES[key].tuning }, true)}>
        <i>{PALETTES[key].colors.map((color, index) => <b key={`${color}-${index}`} style={{ background: color }} />)}</i>{PALETTES[key].label}</button>)}
    </Strip>}
    {view === "fine" && <div className="tray-grid">
      <div className="tray-choice"><span>画面</span><Segmented value={layout} options={[{ value: "framed", label: "框内" }, { value: "fullscreen", label: "全屏" }]}
        onChange={(value) => actions.edit((current) => ({ ...current, background: { ...current.background, layout: value } }), true)} /></div>
      <Slider label="缩放" value={processing.zoom} defaultValue={100} min={100} max={180} suffix="%" onChange={(zoom) => patch({ zoom })} />
      <Slider label="左右取景" value={processing.cropX} defaultValue={50} suffix="%" onChange={(cropX) => patch({ cropX })} />
      <Slider label="上下取景" value={processing.cropY} defaultValue={50} suffix="%" onChange={(cropY) => patch({ cropY })} />
      {processed && <>
        <Slider label="亮度" value={processing.exposure} defaultValue={tuning.exposure} max={55} onChange={(exposure) => patch({ exposure })} />
        <Slider label="对比" value={processing.contrast} defaultValue={tuning.contrast} onChange={(contrast) => patch({ contrast })} />
        <Slider label="色阶压缩" value={processing.threshold} defaultValue={tuning.threshold} onChange={(threshold) => patch({ threshold })} />
        <Slider label="颗粒" value={processing.grain} defaultValue={tuning.grain} onChange={(grain) => patch({ grain })} />
        <Slider label="边缘压暗" value={processing.edge} defaultValue={tuning.edge} onChange={(edge) => patch({ edge })} />
        <Slider label="失焦" value={processing.blur} defaultValue={tuning.blur} max={8} suffix=" px" onChange={(blur) => patch({ blur })} />
      </>}
      {!processed && !fixed && <p className="tray-note">先选一种「色调」，这里就会多出亮度、对比和颗粒。</p>}
      <button type="button" className="tray-remove" onClick={() => { actions.edit((current) => ({ ...current, background: { ...current.background, assetId: undefined } }), true); setView("places"); }}>移除背景</button>
    </div>}
  </>;
}

type TextSettings = Partial<Pick<Scene["dialogue"], "size" | "y" | "charactersPerSecond">>;

function TextBox({ scene, scenes, actions }: Props) {
  const [only, setOnly] = useState(false);
  const apply = only ? actions.edit : actions.editAll;
  const patch = (change: TextSettings) => apply((current) => ({ ...current, dialogue: { ...current.dialogue, ...change } }));
  const { size, y, charactersPerSecond } = scene.dialogue;
  const mixed = !only && scenes.some(({ entryType, dialogue, menu }) => entryType === "scene"
    && (dialogue.size !== size || dialogue.y !== y || dialogue.charactersPerSecond !== charactersPerSecond || menu.enabled !== scene.menu.enabled));
  return <>
    <Head note={mixed ? "各幕现在不一样，改哪一项就统一哪一项" : undefined}>
      <button type="button" title="保留台词，只是不显示" onClick={() => { actions.edit((current) => ({ ...current, dialogue: { ...current.dialogue, enabled: false } }), true); }}>这一幕不要台词框</button>
    </Head>
    <div className="tray-grid">
      <div className="tray-choice"><span>应用到</span><Segmented value={only ? "scene" : "all"} options={[{ value: "all", label: "整部作品" }, { value: "scene", label: "只改这一幕" }]} onChange={(value) => setOnly(value === "scene")} /></div>
      <div className="tray-choice"><span>底部菜单</span><Segmented value={scene.menu.enabled ? "on" : "off"} options={[{ value: "on", label: "显示" }, { value: "off", label: "不显示" }]} onChange={(value) => apply((current) => ({ ...current, menu: { enabled: value === "on" } }), true)} /></div>
      <Slider label="字号" value={size} defaultValue={24} min={20} max={42} suffix=" px" onChange={(value) => patch({ size: value })} />
      <Slider label="框的位置" value={y} defaultValue={520} min={470} max={580} suffix=" px" onChange={(value) => patch({ y: value })} />
      <Slider label="逐字速度" value={charactersPerSecond} defaultValue={28} min={5} max={80} suffix=" 字/秒" onChange={(value) => patch({ charactersPerSecond: value })} />
    </div>
  </>;
}

function Portrait(props: Props) {
  const { scene, shown, line, actions } = props;
  const [fine, setFine] = useState(false);
  const patch = (change: Partial<Scene["portrait"]>, discrete = false) => actions.edit((current) => ({ ...current, portrait: { ...current.portrait, ...change } }), discrete);
  if (fine) return <>
    <Head note="整幕有效"><button type="button" onClick={() => setFine(false)}>回到表情</button></Head>
    <div className="tray-grid">
      <div className="tray-choice"><span>位置</span><Segmented value={scene.portrait.position} options={[{ value: "bottom-left", label: "左下" }, { value: "bottom-right", label: "右下" }]} onChange={(position) => patch({ position }, true)} /></div>
      <Slider label="尺寸" value={scene.portrait.size} defaultValue={170} min={90} max={230} suffix=" px" onChange={(size) => patch({ size })} />
    </div>
  </>;
  return <Looks {...props} kind="portrait" lookKey={PORTRAIT_LOOK} label="头像" currentId={shown.portrait.enabled ? shown.portrait.assetId : undefined}
    changed={line > 0 && PORTRAIT_LOOK in (scene.lines[line - 1]?.looks ?? {})} onChoose={actions.chooseLook}>
    <button type="button" onClick={() => setFine(true)}>微调</button>
    <button type="button" onClick={() => actions.upload("portrait")}>用自己的图</button>
    {scene.portrait.enabled && <button type="button" onClick={() => { patch({ enabled: false }, true); }}>不要头像</button>}
  </Looks>;
}

function EntryActions({ position, actions }: Pick<Props, "position" | "actions">) {
  return <>
    <button type="button" title="放大看画面" onClick={actions.enlarge}>放大</button>
    <button type="button" disabled={position.first} onClick={() => actions.moveEntry(-1)}>上移</button>
    <button type="button" disabled={position.last} onClick={() => actions.moveEntry(1)}>下移</button>
    <button type="button" onClick={actions.duplicateEntry}>复制</button>
    <button type="button" onClick={actions.deleteEntry}>删除</button>
  </>;
}

function Chapter({ scene, position, actions }: Props) {
  const episode = scene.episode!;
  const set = (patch: Partial<EpisodeState>) => actions.edit((current) => ({ ...current, episode: { ...current.episode!, ...patch } }));
  return <>
    <Head title="章节标题"><EntryActions position={position} actions={actions} /></Head>
    <div className="tray-grid">
      <Slider label="字号" value={episode.titleSize} defaultValue={DEFAULT_EPISODE.titleSize} min={120} max={270} suffix=" px" onChange={(titleSize) => set({ titleSize })} />
      <Slider label="字距" value={episode.tracking} defaultValue={DEFAULT_EPISODE.tracking} min={-4} max={18} suffix=" px" onChange={(tracking) => set({ tracking })} />
      <Slider label="油墨磨损" value={episode.distress} defaultValue={DEFAULT_EPISODE.distress} onChange={(distress) => set({ distress })} />
      <Slider label="水平错片" value={episode.slices} defaultValue={DEFAULT_EPISODE.slices} onChange={(slices) => set({ slices })} />
    </div>
  </>;
}

/** Nothing selected: an inventory of the scene, so every setting has a visible way in. */
function Contents({ scene, shown, number, position, assets, urls, actions }: Props) {
  const { select } = actions;
  const place = assets.find((asset) => asset.id === scene.background.assetId);
  return <>
    <Head title={`第 ${number} 幕`} note="点画面上的东西，或点上面的标签"><EntryActions position={position} actions={actions} /></Head>
    <Strip label="这一幕里有">
      {place ? <Card kind="view" image={place.mimeType.startsWith("video/") ? undefined : urls.get(place.id)} label={`背景：${placeName(place.name)}`} text={placeName(place.name)} onClick={() => select("background")} />
        : <Card kind="add" label="添加背景" text="＋ 背景" onClick={() => select("background")} />}
      {scene.sprites.items.map((base, index) => {
        const { assetId } = shown.sprites.items[index];
        const later = scene.lines.map((line) => line.looks[base.id]).find(Boolean);
        const asset = assets.find((item) => item.id === (assetId ?? base.assetId ?? later));
        const away = !scene.sprites.enabled || !base.visible || !assetId;
        return <Card key={base.id} kind={asset && !asset.source ? "plain" : "face"} image={asset && urls.get(asset.id)} dim={away} label={base.label}
          title={away ? `${base.label}（不在画面上）` : base.label} text={away ? <>{base.label}<small>不在场</small></> : base.label} onClick={() => select(base.id)} />;
      })}
      {scene.portrait.enabled && <Card kind="plain" image={shown.portrait.assetId && urls.get(shown.portrait.assetId)} label="头像" text="头像" onClick={() => select("portrait")} />}
      {scene.dialogue.enabled && <Card kind="plain" label="台词框" text={<>台词框<small>字号 {scene.dialogue.size}</small></>} onClick={() => select("dialogue")} />}
      {scene.date.enabled && <Card kind="plain" label="日期" text={<>日期<small>{scene.date.text}</small></>} onClick={() => select("date")} />}
      {scene.snow.enabled && <Card kind="plain" label="飘雪" text={<>飘雪<small>密度 {scene.snow.density}</small></>} onClick={() => select("snow")} />}
      <Card kind="add" label="添加人物" text="＋ 人物" onClick={() => select("people")} />
    </Strip>
  </>;
}

function DateText({ scene, actions }: Props) {
  const patch = (change: Partial<Scene["date"]>, discrete = false) => actions.edit((current) => ({ ...current, date: { ...current.date, ...change } }), discrete);
  return <>
    <Head><button type="button" onClick={() => { patch({ enabled: false }, true); }}>不要日期</button></Head>
    <div className="tray-grid">
      <label className="tray-field"><span>文字</span><input value={scene.date.text} onChange={(event) => patch({ text: event.target.value })} /></label>
      <Slider label="左右" value={scene.date.x} defaultValue={150} min={40} max={300} suffix=" px" onChange={(x) => patch({ x })} />
      <Slider label="上下" value={scene.date.y} defaultValue={66} min={30} max={85} suffix=" px" onChange={(y) => patch({ y })} />
    </div>
  </>;
}

function Snow({ scene, actions }: Props) {
  const patch = (change: Partial<Scene["snow"]>, discrete = false) => actions.edit((current) => ({ ...current, snow: { ...current.snow, ...change } }), discrete);
  return <>
    <Head><button type="button" onClick={() => { patch({ enabled: false }, true); }}>停雪</button></Head>
    <div className="tray-grid">
      <Slider label="密度" value={scene.snow.density} defaultValue={36} min={5} max={100} onChange={(density) => patch({ density })} />
      <Slider label="速度" value={scene.snow.speed} defaultValue={35} min={5} max={100} onChange={(speed) => patch({ speed })} />
      <Slider label="大小" value={scene.snow.size} defaultValue={5} min={1} max={12} suffix=" px" onChange={(size) => patch({ size })} />
      <Slider label="摆动" value={scene.snow.drift} defaultValue={24} min={0} max={80} suffix=" px" onChange={(drift) => patch({ drift })} />
      <label className="tray-field"><span>颜色</span><input type="color" value={scene.snow.color} onChange={(event) => patch({ color: event.target.value })} /></label>
    </div>
  </>;
}

/** Who says the current line. The script has the same field in its margin. */
function NameText({ scene, scenes, line, actions }: Props) {
  const lines = getLines(scene);
  const { speaker } = lines[line];
  const patch = (value: string, discrete = false) => actions.edit((current) => setLines(current, getLines(current).map((entry, index) => index === line ? { ...entry, speaker: value } : entry)), discrete);
  const names = [...new Set([...scenes.flatMap((entry) => entry.entryType === "scene" ? getLines(entry).map((item) => item.speaker.trim()) : []).filter(Boolean), ...CAST])];
  return <>
    <Head note={`第 ${line + 1} 句由谁来说 · 独白不显示名字牌`}>
      <label className="tray-name"><span>名字</span><input aria-label="名字" placeholder="自己填一个" maxLength={30} value={speaker} onChange={(event) => patch(event.target.value)} /></label>
    </Head>
    <Strip label="选择名字">
      <Card kind="plain" label="独白" text={<>独白<small>没有名字</small></>} pressed={!speaker} onClick={() => patch("", true)} />
      {names.map((name) => <Card key={name} kind="plain" label={name} text={name} pressed={speaker === name} onClick={() => patch(name, true)} />)}
    </Strip>
  </>;
}

function content(props: Props) {
  const { scene, shown, selection, actions } = props;
  if (scene.entryType === "episode") return <Chapter {...props} />;
  const enable = (key: "dialogue" | "date" | "snow") => actions.edit((current) => ({ ...current, [key]: { ...current[key], enabled: true } }), true);
  const sprite = shown.sprites.items.find((item) => item.id === selection);
  if (sprite) return <Figure key={sprite.id} {...props} sprite={sprite} />;
  switch (selection) {
    case "people": return <People {...props} />;
    case "background": return <Background key={scene.id} {...props} />;
    case "portrait": return <Portrait {...props} />;
    case "name": return scene.dialogue.enabled ? <NameText {...props} /> : <Off note="这一幕没有台词框，所以不显示名字" label="添加台词框" text="＋ 台词框" onClick={() => enable("dialogue")} />;
    case "dialogue": return scene.dialogue.enabled ? <TextBox {...props} /> : <Off note="这一幕没有台词框" label="添加台词框" text="＋ 台词框" onClick={() => enable("dialogue")} />;
    case "date": return scene.date.enabled ? <DateText {...props} /> : <Off note="这一幕不显示日期" label="添加日期" text="＋ 日期" onClick={() => enable("date")} />;
    case "snow": return scene.snow.enabled ? <Snow {...props} /> : <Off note="这一幕没有下雪" label="下雪" text="＋ 下雪" onClick={() => enable("snow")} />;
    default: return <Contents {...props} />;
  }
}

/** Every kind of setting, always in sight; a lit dot marks what the scene already has. */
function Tabs({ scene, shown, line, selection, actions }: Props) {
  const person = scene.sprites.items.some((item) => item.id === selection);
  const tabs: { key: Selection; label: string; on?: boolean }[] = [
    { key: null, label: "这一幕" },
    { key: "background", label: "背景", on: !!scene.background.assetId },
    { key: "people", label: "人物", on: shown.sprites.enabled && shown.sprites.items.some((item) => item.visible && item.assetId) },
    { key: "portrait", label: "头像", on: shown.portrait.enabled && !!shown.portrait.assetId },
    { key: "name", label: "名字", on: scene.dialogue.enabled && !!getLines(scene)[line]?.speaker },
    { key: "date", label: "日期", on: scene.date.enabled },
    { key: "snow", label: "飘雪", on: scene.snow.enabled },
    { key: "dialogue", label: "台词框", on: scene.dialogue.enabled },
  ];
  return <div className="tray-tabs" role="tablist" aria-label="这一幕的设置">{tabs.map(({ key, label, on }) =>
    <button key={label} type="button" role="tab" aria-selected={person ? key === "people" : selection === key} className={on ? "is-on" : ""}
      title={key && !on ? `${label}（现在没有）` : label} onClick={() => actions.select(key)}>{label}</button>)}</div>;
}

/** One place, always in the same spot, for whatever is selected on the picture. */
export function Tray(props: Props) {
  return <section className="tray" aria-label="选中内容的设置">{props.scene.entryType === "scene" && <Tabs {...props} />}{content(props)}</section>;
}
