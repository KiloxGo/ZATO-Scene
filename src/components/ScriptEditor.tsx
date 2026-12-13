import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ClipboardEvent, KeyboardEvent } from "react";
import { placeName } from "../catalog";
import { episodeLabel, isAutoLabel } from "../model";
import type { DialogueLine, EpisodeState, Scene } from "../model";
import { CAST, PORTRAIT_LOOK, createLine, getLines, lineCount, parseScript } from "../script";
import type { StoredAsset } from "../storage";

const NAMES_ID = "script-names";
type LineUpdate = (lines: DialogueLine[]) => DialogueLine[];
type Caret = number | "end";

/** Everything a scene can ask for. One stable object, so untouched scenes never render again. */
type Actions = {
  activate: (sceneId: string, line: number) => void;
  focus: (sceneId: string, line: number, caret: Caret) => void;
  /** Discrete edits are their own undo step; typing is grouped. */
  editLines: (sceneId: string, update: LineUpdate, discrete?: boolean) => void;
  editScene: (sceneId: string, update: (scene: Scene) => Scene, discrete?: boolean) => void;
  pick: (key: string, sceneId: string, line: number) => void;
  paste: (event: ClipboardEvent<HTMLTextAreaElement>, sceneId: string, line: number) => void;
  addScene: (afterId: string) => void;
  addChapter: (afterId: string | null) => void;
  play: () => void;
};

const nextIn = (area: HTMLTextAreaElement, step: -1 | 1) => {
  const areas = [...document.querySelectorAll<HTMLTextAreaElement>(".script-line textarea")];
  return areas[areas.indexOf(area) + step];
};

function LineTools({ line, first, last, only, onPatch, onMove, onRemove, onPlay }: {
  line: DialogueLine; first: boolean; last: boolean; only: boolean;
  onPatch: (change: Partial<DialogueLine>, discrete?: boolean) => void;
  onMove: (direction: -1 | 1) => void; onRemove: () => void; onPlay: () => void;
}) {
  const [timing, setTiming] = useState(false);
  return <div className="script-tools">
    {line.pause > 0 || timing
      ? <label className="script-pause" title="出现文字之前的沉默">先沉默<input type="number" min={0} max={10} step={0.5} aria-label="停顿秒数" value={line.pause} onBlur={() => setTiming(false)}
          onFocus={() => setTiming(true)} onChange={(event) => onPatch({ pause: Math.min(10, Math.max(0, Number(event.target.value) || 0)) })} />秒</label>
      : <button type="button" title="出现文字之前停一会儿" onClick={() => onPatch({ pause: 1 }, true)}>先沉默一下</button>}
    <button type="button" aria-pressed={line.auto} title="点一下切换" onClick={() => onPatch({ auto: !line.auto }, true)}>{line.auto ? "说完自动接下一句" : "说完等点击"}</button>
    <button type="button" onClick={onPlay}>从这句播放</button>
    <span className="script-order">
      <button type="button" aria-label="上移这一句" title="上移" disabled={first} onClick={() => onMove(-1)}>↑</button>
      <button type="button" aria-label="下移这一句" title="下移" disabled={last} onClick={() => onMove(1)}>↓</button>
      <button type="button" aria-label="删去这一句" title="删去" disabled={only} onClick={onRemove}>×</button>
    </span>
  </div>;
}

/** The face in the margin: on the first line, and wherever somebody's look changes. */
function lineMark(scene: Scene, line: DialogueLine, index: number) {
  if (index === 0) {
    const shown = scene.sprites.enabled ? scene.sprites.items.filter((sprite) => sprite.visible && sprite.assetId) : [];
    const sprite = shown.find((item) => item.label === line.speaker) ?? shown[0];
    return sprite ? { key: sprite.id, label: sprite.label, assetId: sprite.assetId } : undefined;
  }
  const changed = scene.sprites.items.filter((item) => item.id in line.looks);
  const sprite = changed.find((item) => item.label === line.speaker) ?? changed[0];
  if (sprite) return { key: sprite.id, label: sprite.label, assetId: line.looks[sprite.id] };
  return PORTRAIT_LOOK in line.looks ? { key: PORTRAIT_LOOK, label: "头像", assetId: line.looks[PORTRAIT_LOOK] } : undefined;
}

type BlockProps = { scene: Scene; number: number; active: boolean; activeLine: number; last: boolean; assets: StoredAsset[]; urls: ReadonlyMap<string, string>; actions: Actions };

const SceneBlock = memo(function SceneBlock({ scene, number, active, activeLine, last, assets, urls, actions }: BlockProps) {
  const lines = useMemo(() => getLines(scene), [scene]);
  const place = assets.find((asset) => asset.id === scene.background.assetId);
  const placeUrl = place && !place.mimeType.startsWith("video/") ? urls.get(place.id) : undefined;
  const edit = (update: LineUpdate, discrete = false) => actions.editLines(scene.id, update, discrete);
  const patch = (index: number, change: Partial<DialogueLine>, discrete = false) =>
    edit((current) => current.map((line, position) => position === index ? { ...line, ...change } : line), discrete);
  const remove = (index: number) => {
    edit((current) => current.filter((_, position) => position !== index), true);
    actions.focus(scene.id, Math.max(0, index - 1), index > 0 ? "end" : 0);
  };
  const move = (index: number, direction: -1 | 1) => {
    edit((current) => {
      const next = [...current];
      [next[index], next[index + direction]] = [next[index + direction], next[index]];
      return next;
    }, true);
    actions.focus(scene.id, index + direction, "end");
  };
  const append = () => {
    edit((current) => [...current, createLine({ speaker: current.at(-1)!.speaker })], true);
    actions.focus(scene.id, lines.length, 0);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>, index: number) => {
    // Enter also confirms a Chinese input candidate; that must never split a line.
    if (event.nativeEvent.isComposing || event.keyCode === 229 || event.ctrlKey || event.metaKey || event.altKey) return;
    const { selectionStart: start, selectionEnd: end, value } = event.currentTarget;
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      edit((current) => [
        ...current.slice(0, index),
        { ...current[index], text: value.slice(0, start) },
        createLine({ speaker: current[index].speaker, text: value.slice(end) }),
        ...current.slice(index + 1),
      ], true);
      actions.focus(scene.id, index + 1, 0);
    } else if (event.key === "Backspace" && start === 0 && end === 0 && index > 0) {
      event.preventDefault();
      edit((current) => current.flatMap((line, position) => position === index ? []
        : position === index - 1 ? [{ ...line, text: line.text + value }] : [line]), true);
      actions.focus(scene.id, index - 1, lines[index - 1].text.length);
    } else if (!event.shiftKey && (event.key === "ArrowUp" && end === 0 || event.key === "ArrowDown" && start === value.length)) {
      // The script is continuous: the arrows walk on into the neighbouring scene.
      const up = event.key === "ArrowUp";
      const next = nextIn(event.currentTarget, up ? -1 : 1);
      if (!next) return;
      event.preventDefault();
      next.focus();
      const caret = up ? next.value.length : 0;
      next.setSelectionRange(caret, caret);
    }
  };

  const silent = lineCount(scene) === 1 && !scene.dialogue.enabled;
  return <section className={`script-scene ${active ? "is-active" : ""}`} data-scene={scene.id} aria-label={`第 ${number} 幕`}>
    <header>
      <button type="button" className="scene-place" title="换背景" aria-label={`更换第 ${number} 幕的背景`} onClick={() => actions.pick("background", scene.id, active ? activeLine : 0)}>
        {placeUrl ? <img src={placeUrl} alt="" loading="lazy" /> : <span aria-hidden="true">{place ? "▶" : "＋"}</span>}
      </button>
      <span className="scene-number">第 {number} 幕</span>
      <input aria-label={`第 ${number} 幕的名字`} value={isAutoLabel(scene.label) ? "" : scene.label} placeholder={place ? placeName(place.name) : "还没有背景"}
        onFocus={() => { if (!active) actions.activate(scene.id, 0); }}
        onChange={(event) => { const label = event.target.value; actions.editScene(scene.id, (current) => ({ ...current, label: label || `场景 ${number}` })); }} />
    </header>
    {silent ? <div className={`script-silent ${active ? "is-active" : ""}`}><button type="button" onClick={() => actions.activate(scene.id, 0)}>只有画面，没有台词</button>
      <button type="button" onClick={() => { actions.editScene(scene.id, (current) => ({ ...current, dialogue: { ...current.dialogue, enabled: true } }), true); actions.focus(scene.id, 0, "end"); }}>写台词</button></div>
      : <ol className="script-lines">{lines.map((line, index) => {
        const current = active && index === activeLine;
        const mark = lineMark(scene, line, index);
        const markUrl = mark?.assetId ? urls.get(mark.assetId) : undefined;
        const face = mark?.key !== PORTRAIT_LOOK && assets.find((asset) => asset.id === mark?.assetId)?.source;
        return <li key={line.id} data-line={index} className={`script-line ${current ? "is-active" : ""} ${line.speaker ? "" : "is-narration"} ${index > 0 && lines[index - 1].speaker === line.speaker ? "is-same" : ""}`}
          onFocus={() => { if (!current) actions.activate(scene.id, index); }}>
          {mark ? <button type="button" className={`script-mark ${face ? "is-face" : ""}`} title={`${mark.label}：换表情`} aria-label={`第 ${index + 1} 句，${mark.label}的表情`} onClick={() => actions.pick(mark.key, scene.id, index)}>
            {markUrl ? <img src={markUrl} alt="" loading="lazy" /> : <span>离场</span>}</button> : <span />}
          <input className="script-speaker" list={NAMES_ID} aria-label={`第 ${index + 1} 句说话人`} placeholder="独白" value={line.speaker}
            onChange={(event) => patch(index, { speaker: event.target.value })}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
              event.preventDefault();
              event.currentTarget.parentElement?.querySelector("textarea")?.focus();
            }} />
          <div className="script-body">
            {!current && (line.pause > 0 || line.auto) && <p className="script-notes">{line.pause > 0 && <span>停 {line.pause} 秒</span>}{line.auto && <span>自动接下一句</span>}</p>}
            <textarea rows={1} aria-label={`第 ${index + 1} 句台词`} placeholder="写下这一句……" value={line.text}
              onChange={(event) => patch(index, { text: event.target.value })}
              onKeyDown={(event) => onKeyDown(event, index)} onPaste={(event) => actions.paste(event, scene.id, index)} />
          </div>
          {current && <LineTools line={line} first={index === 0} last={index === lines.length - 1} only={lines.length === 1}
              onPatch={(change, discrete) => patch(index, change, discrete)} onMove={(direction) => move(index, direction)} onRemove={() => remove(index)} onPlay={actions.play} />}
        </li>;
      })}</ol>}
    {(active || last) && <footer className="script-next">
      {!silent && <button type="button" onClick={append}>＋ 下一句</button>}
      <button type="button" onClick={() => actions.addScene(scene.id)}>＋ 下一幕</button>
      <button type="button" onClick={() => actions.addChapter(scene.id)}>＋ 章节标题</button>
    </footer>}
  </section>;
});

const ChapterBlock = memo(function ChapterBlock({ scene, active, last, actions }: { scene: Scene; active: boolean; last: boolean; actions: Actions }) {
  const episode = scene.episode!;
  const set = (patch: Partial<EpisodeState>) => actions.editScene(scene.id, (current) => {
    const next = { ...current.episode!, ...patch };
    return { ...current, episode: next, label: episodeLabel(next) };
  });
  return <section className={`script-chapter ${active ? "is-active" : ""}`} data-scene={scene.id} aria-label="章节标题" onFocus={() => { if (!active) actions.activate(scene.id, 0); }}>
    <label className="chapter-number">[EPISODE <input aria-label="Episode 编号" value={episode.episode} maxLength={3} onChange={(event) => set({ episode: event.target.value })} />]</label>
    <input className="chapter-title" aria-label="标题" placeholder="章节标题" value={episode.title} maxLength={18} onChange={(event) => set({ title: event.target.value })} />
    {(active || last) && <footer className="script-next"><button type="button" onClick={() => actions.addScene(scene.id)}>＋ 下一幕</button></footer>}
  </section>;
});

/** The whole work at a glance, for finding a scene and for putting scenes in order. */
function Outline({ scenes, activeSceneId, assets, urls, onOpen, onDrop }: {
  scenes: Scene[]; activeSceneId: string; assets: StoredAsset[]; urls: ReadonlyMap<string, string>;
  onOpen: (sceneId: string) => void; onDrop: (sceneId: string, targetId: string) => void;
}) {
  const [dragged, setDragged] = useState("");
  const [over, setOver] = useState("");
  return <ol className="script-outline" aria-label="目录">{scenes.map((scene, index) => {
    const place = assets.find((asset) => asset.id === scene.background.assetId);
    const chapter = scene.entryType === "episode";
    const number = scenes.slice(0, index + 1).filter((entry) => entry.entryType === "scene").length;
    return <li key={scene.id} className={`${scene.id === activeSceneId ? "is-active" : ""} ${scene.id === dragged ? "is-dragged" : ""} ${scene.id === over && over !== dragged ? "is-target" : ""} ${chapter ? "is-chapter" : ""}`} draggable
      onDragStart={(event) => { event.dataTransfer.effectAllowed = "move"; setDragged(scene.id); }}
      onDragEnd={() => { setDragged(""); setOver(""); }} onDragOver={(event) => { event.preventDefault(); if (over !== scene.id) setOver(scene.id); }}
      onDrop={(event) => { event.preventDefault(); if (dragged && dragged !== scene.id) onDrop(dragged, scene.id); setDragged(""); setOver(""); }}>
      <button type="button" aria-current={scene.id === activeSceneId || undefined} onClick={() => onOpen(scene.id)}>
        {chapter ? <strong>{scene.label}</strong> : <>
          <span className="outline-picture">{place && !place.mimeType.startsWith("video/") && <img src={urls.get(place.id)} alt="" loading="lazy" />}</span>
          <span className="outline-copy"><strong>第 {number} 幕 · {isAutoLabel(scene.label) ? placeName(place?.name) || "没有背景" : scene.label}</strong><small>{scene.dialogue.enabled ? scene.dialogue.text || "还没写" : "只有画面"}</small></span>
          <small>{lineCount(scene)} 句</small></>}
      </button>
    </li>;
  })}</ol>;
}

export function ScriptEditor({ scenes, activeSceneId, activeLine, blank, assets, urls, onActivate, onEditLines, onEditScene, onPick, onAddScene, onAddChapter, onMoveScene, onPlay, onExample }: {
  scenes: Scene[]; activeSceneId: string; activeLine: number;
  /** Nothing has been written yet. */
  blank: boolean;
  assets: StoredAsset[]; urls: ReadonlyMap<string, string>;
  onActivate: Actions["activate"]; onEditLines: Actions["editLines"]; onEditScene: Actions["editScene"]; onPick: Actions["pick"];
  onAddScene: Actions["addScene"]; onAddChapter: Actions["addChapter"]; onPlay: () => void;
  onMoveScene: (sceneId: string, targetId: string) => void; onExample: () => void;
}) {
  const [outline, setOutline] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<{ sceneId: string; line: number; caret: Caret } | null>(null);
  const namesRef = useRef<string[]>([]);
  const playRef = useRef(onPlay);
  const names = useMemo(() => [...new Set([...scenes.flatMap((scene) => scene.entryType === "scene" ? getLines(scene).map((line) => line.speaker.trim()) : []).filter(Boolean), ...CAST])], [scenes]);

  useEffect(() => { namesRef.current = names; playRef.current = onPlay; });
  useEffect(() => {
    const target = pendingFocus.current;
    const scene = target && rootRef.current?.querySelector(`[data-scene="${target.sceneId}"]`);
    const area = scene?.querySelector<HTMLTextAreaElement>(`[data-line="${target!.line}"] textarea`);
    if (!target || !area) return;
    pendingFocus.current = null;
    const caret = target.caret === "end" ? area.value.length : target.caret;
    area.focus();
    area.setSelectionRange(caret, caret);
  });

  // The line being written stays in view together with its controls.
  useEffect(() => {
    if (!blank) rootRef.current?.querySelector(".script-line.is-active")?.scrollIntoView({ block: "nearest" });
  }, [activeSceneId, activeLine, blank]);

  const focus = useCallback<Actions["focus"]>((sceneId, line, caret) => {
    pendingFocus.current = { sceneId, line, caret };
    onActivate(sceneId, line);
  }, [onActivate]);
  const paste = useCallback<Actions["paste"]>((event, sceneId, index) => {
    const parsed = parseScript(event.clipboardData.getData("text/plain"), namesRef.current);
    if (parsed.length < 2) return;
    event.preventDefault();
    const { selectionStart, selectionEnd, value } = event.currentTarget;
    const replace = value.trim() === "" || selectionEnd - selectionStart === value.length;
    onEditLines(sceneId, (current) => {
      const [first, ...rest] = parsed;
      return [
        ...current.slice(0, index),
        ...(replace ? [{ ...current[index], ...first }] : [current[index], createLine(first)]),
        ...rest.map((line) => createLine(line)),
        ...current.slice(index + 1),
      ];
    }, true);
    focus(sceneId, index + parsed.length - (replace ? 1 : 0), "end");
  }, [focus, onEditLines]);
  const play = useCallback(() => playRef.current(), []);
  const actions = useMemo<Actions>(() => ({ activate: onActivate, focus, editLines: onEditLines, editScene: onEditScene, pick: onPick, paste, addScene: onAddScene, addChapter: onAddChapter, play }),
    [onActivate, focus, onEditLines, onEditScene, onPick, paste, onAddScene, onAddChapter, play]);

  const numbers = new Map(scenes.filter((scene) => scene.entryType === "scene").map((scene, index) => [scene.id, index + 1]));
  return <div ref={rootRef} className="script-editor">
    <datalist id={NAMES_ID}>{names.map((name) => <option key={name} value={name} />)}</datalist>
    <nav className="script-nav" aria-label="剧本">
      {!outline && scenes[0].entryType !== "episode" && <button type="button" onClick={() => onAddChapter(null)}>＋ 开头加章节标题</button>}
      {(outline || scenes.length > 1) && <button type="button" className="outline-toggle" aria-pressed={outline} onClick={() => setOutline(!outline)}>{outline ? "回到剧本" : "目录"}</button>}
    </nav>
    {outline ? <>
      <p className="script-hint">点一下跳到那一幕。拖动，或用「上移」「下移」调整顺序。</p>
      <Outline scenes={scenes} activeSceneId={activeSceneId} assets={assets} urls={urls} onDrop={onMoveScene}
        onOpen={(sceneId) => { setOutline(false); if (scenes.find((scene) => scene.id === sceneId)?.entryType === "scene") focus(sceneId, 0, "end"); else onActivate(sceneId, 0); }} />
    </> : scenes.map((scene, index) => scene.entryType === "episode"
      ? <ChapterBlock key={scene.id} scene={scene} active={scene.id === activeSceneId} last={index === scenes.length - 1} actions={actions} />
      : <SceneBlock key={scene.id} scene={scene} number={numbers.get(scene.id)!} active={scene.id === activeSceneId} activeLine={scene.id === activeSceneId ? activeLine : -1}
          last={index === scenes.length - 1} assets={assets} urls={urls} actions={actions} />)}
    {blank && <div className="script-start">
      <p>回车写下一句，Shift + 回车换行。也可以直接粘贴整段剧本，「玛丽娜：……」会识别出说话人。</p>
      <button type="button" onClick={onExample}>先看一个示例 →</button>
    </div>}
  </div>;
}
