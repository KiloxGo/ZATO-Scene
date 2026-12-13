import { useMemo, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent, ReactNode } from "react";
import { BG_FRAME, PLAYBACK_SCALE, STAGE } from "../model";
import type { AssetMap, EpisodeState, Mode, Scene, SpriteInstance } from "../model";
import { SPRITE_SCALE, figureRect, hitsFigure, placeSprite, spriteCenterX } from "../spriteGeometry";
import type { Rect } from "../spriteGeometry";
import { PORTRAIT_LOOK } from "../script";
import { useCanvasPreview } from "../useCanvasPreview";

type Placement = Partial<Pick<SpriteInstance, "position" | "offsetX" | "offsetY" | "scale">>;
type Pending = { id: string; placement: Placement; guideX?: number };
type Drag = { sprite: SpriteInstance; kind: "move" | "scale"; x: number; y: number; moved: boolean };

const CLICK_SLOP = 4;
const box = (rect: Rect) => ({
  left: `${rect.x / STAGE.width * 100}%`, top: `${rect.y / STAGE.height * 100}%`,
  width: `${rect.width / STAGE.width * 100}%`, height: `${rect.height / STAGE.height * 100}%`,
});
const clampScale = (value: number) => Math.round(Math.min(SPRITE_SCALE.max, Math.max(SPRITE_SCALE.min, value)));

export function Stage({ scene, mode, episode, assets, fontReady, enabled, label, selection, onSelect, onPlace, onEditText, children }: {
  scene: Scene; mode: Mode; episode: EpisodeState; assets: AssetMap; fontReady: boolean; enabled: boolean; label: string;
  /** The part whose settings are open: a sprite id, "background", "date", "dialogue" or "portrait". */
  selection: string | null;
  onSelect: (key: string | null) => void;
  /** Called once when a drag or a run of key presses ends, so it undoes as one step. */
  onPlace: (spriteId: string, placement: Placement) => void;
  /** The words themselves were clicked: put the cursor in the script. */
  onEditText: () => void;
  children?: ReactNode;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  // Pointer moves may not have rendered yet when the pointer is released.
  const latest = useRef<Pending | null>(null);
  const preview = (value: Pending | null) => { latest.current = value; setPending(value); };
  // A drag stays local to the stage: the editor around it does not re-render.
  const shown = useMemo(() => pending ? { ...scene, sprites: { ...scene.sprites,
    items: scene.sprites.items.map((sprite) => sprite.id === pending.id ? { ...sprite, ...pending.placement } : sprite) } } : scene, [scene, pending]);
  useCanvasPreview(canvasRef, shown, mode, episode, assets, fontReady, enabled);

  const sprites = mode === "dialogue" && shown.sprites.enabled ? shown.sprites.items.flatMap((sprite) => {
    const image = sprite.visible && sprite.assetId ? assets.get(sprite.assetId) : undefined;
    if (!image) return [];
    const rect = figureRect(sprite, image);
    // The dialogue box hides the legs, so the handle frame ends where it starts.
    const hidden = shown.dialogue.enabled && rect.y < shown.dialogue.y ? Math.max(0, rect.y + rect.height - shown.dialogue.y) : 0;
    return [{ sprite, image, rect: { ...rect, height: rect.height - hidden } }];
  }) : [];

  const toStage = (event: PointerEvent) => {
    const frame = frameRef.current!.getBoundingClientRect();
    return { x: (event.clientX - frame.left) / frame.width * STAGE.width, y: (event.clientY - frame.top) / frame.height * STAGE.height };
  };
  const commit = () => {
    if (latest.current) onPlace(latest.current.id, latest.current.placement);
    preview(null);
  };

  const onPointerDown = (event: PointerEvent<HTMLElement>, own: SpriteInstance, kind: Drag["kind"]) => {
    if (event.button !== 0 || drag.current) return;
    event.preventDefault();
    event.stopPropagation();
    const point = toStage(event);
    // Boxes overlap; the frontmost figure actually under the pointer wins.
    const hit = kind === "move" ? [...sprites].reverse().find(({ sprite, image }) => hitsFigure(sprite, image, point.x, point.y))?.sprite ?? own : own;
    event.currentTarget.setPointerCapture(event.pointerId);
    frameRef.current?.querySelector<HTMLElement>(`[data-sprite="${hit.id}"]`)?.focus({ preventScroll: true });
    drag.current = { sprite: hit, kind, ...point, moved: false };
    onSelect(hit.id);
  };
  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const current = drag.current;
    if (!current) return;
    const point = toStage(event);
    const { sprite } = current;
    const pixel = STAGE.width / frameRef.current!.clientWidth;
    if (!current.moved && Math.hypot(point.x - current.x, point.y - current.y) < CLICK_SLOP * pixel) return;
    current.moved = true;
    if (current.kind === "scale") {
      const floor = STAGE.height + sprite.offsetY;
      preview({ id: sprite.id, placement: { scale: clampScale(sprite.scale * (floor - point.y) / Math.max(1, floor - current.y)) } });
    } else {
      const { guideX, ...placement } = placeSprite(sprite.position, spriteCenterX(sprite) + point.x - current.x, sprite.offsetY + point.y - current.y, !event.altKey);
      preview({ id: sprite.id, placement, guideX });
    }
  };
  const onPointerUp = () => {
    const current = drag.current;
    drag.current = null;
    if (!current) return;
    if (current.moved) commit();
  };
  const onPointerCancel = () => { drag.current = null; preview(null); };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>, sprite: SpriteInstance) => {
    if (event.ctrlKey || event.metaKey || drag.current) return;
    const step = event.shiftKey ? 20 : 4;
    const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    const grow = { "+": 2, "=": 2, "-": -2 }[event.key];
    if (!move && !grow) return;
    event.preventDefault();
    const placement = { ...pending?.placement };
    if (move) {
      const next = placeSprite(sprite.position, spriteCenterX(sprite) + move[0], sprite.offsetY + move[1], false);
      Object.assign(placement, { position: next.position, offsetX: next.offsetX, offsetY: next.offsetY });
    }
    if (grow) placement.scale = clampScale(sprite.scale + grow);
    preview({ id: sprite.id, placement });
  };
  const commitKeys = () => { if (!drag.current && latest.current) commit(); };

  const { dialogue, portrait } = shown;
  const part = (key: string) => `stage-part ${selection === key ? "is-active" : ""}`;
  return <div className="stage-slot"><div ref={frameRef} className={`canvas-frame mode-${mode} ${pending ? "is-adjusting" : ""}`}>
    <canvas ref={canvasRef} width={STAGE.width * PLAYBACK_SCALE} height={STAGE.height * PLAYBACK_SCALE} aria-label={label} onClick={() => { if (mode === "episode") onEditText(); else onSelect(null); }} />
    {mode === "dialogue" && <button type="button" className={part("background")} aria-label="画面上的背景" title="点击换背景"
      style={box(scene.background.layout === "framed" ? BG_FRAME : { x: 0, y: 0, width: STAGE.width, height: STAGE.height })} onClick={() => onSelect("background")} />}
    {mode === "dialogue" && scene.date.enabled && <button type="button" className={part("date")} aria-label="画面上的日期" title="点击改日期"
      style={box({ x: scene.date.x - 8, y: scene.date.y - 28, width: Math.max(60, [...scene.date.text].length * 24 + 16), height: 40 })} onClick={() => onSelect("date")} />}
    {sprites.map(({ sprite, rect }) => <button key={sprite.id} type="button" data-sprite={sprite.id} className={`stage-sprite ${sprite.id === selection ? "is-active" : ""}`} style={box(rect)}
      aria-label={`画面上的${sprite.label}`} title="拖动摆放，点击换表情；方向键微调，+ / − 缩放"
      onPointerDown={(event) => onPointerDown(event, sprite, "move")} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerCancel}
      onClick={(event) => { if (event.detail === 0) onSelect(sprite.id); }}
      onKeyDown={(event) => onKeyDown(event, sprite)} onKeyUp={commitKeys} onFocus={() => onSelect(sprite.id)} onBlur={commitKeys} />)}
    {mode === "dialogue" && dialogue.enabled && <button type="button" className="stage-dialogue" tabIndex={-1} aria-label="编辑画面上的这句话" title="点击编辑这一句"
      style={box({ x: 150, y: dialogue.y, width: 980, height: STAGE.height - dialogue.y })} onClick={() => { onSelect("dialogue"); onEditText(); }} />}
    {mode === "dialogue" && dialogue.enabled && portrait.enabled && portrait.assetId && <button type="button" className="stage-portrait" aria-label="画面上的头像" title="点击换头像表情"
      style={box({ x: portrait.position === "bottom-right" ? 1112 - portrait.size : 168, y: dialogue.y - 10, width: portrait.size, height: portrait.size })} onClick={() => onSelect(PORTRAIT_LOOK)} />}
    {sprites.filter(({ sprite }) => sprite.id === selection).map(({ sprite, rect }) => <span key={sprite.id} className="stage-scale" title="上下拖动缩放" aria-hidden="true"
      style={{ left: `${(rect.x + rect.width) / STAGE.width * 100}%`, top: `${rect.y / STAGE.height * 100}%` }}
      onPointerDown={(event) => onPointerDown(event, sprite, "scale")} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerCancel} />)}
    {pending?.guideX !== undefined && <i className="stage-guide" style={{ left: `${pending.guideX / STAGE.width * 100}%` }} />}
    {children}
  </div></div>;
}
