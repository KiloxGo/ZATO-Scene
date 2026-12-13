import { STAGE, assetElementSize } from "./model";
import type { AssetElement, SpriteInstance } from "./model";

export const SPRITE_ANCHORS = { left: STAGE.width * 0.34, center: STAGE.width * 0.5, right: STAGE.width * 0.66 };
export const SPRITE_SCALE = { min: 40, max: 160 };
const OFFSET_X = 500;
const OFFSET_Y = 300;
const SNAP = 12;
const MASK_SIZE = 120;

export type Rect = { x: number; y: number; width: number; height: number };
type Placement = Pick<SpriteInstance, "position" | "offsetX" | "offsetY" | "scale" | "flipX">;

export const spriteCenterX = (sprite: Pick<SpriteInstance, "position" | "offsetX">) => SPRITE_ANCHORS[sprite.position] + sprite.offsetX;

/** Where the whole picture, including its transparent margin, is painted. */
export function spriteRect(sprite: Placement, image: AssetElement): Rect {
  const source = assetElementSize(image);
  // Original sprites use a 720 px-high canvas, so 100% maps one-to-one to the
  // stage. They stand on its floor; the dialogue box masks their lower body.
  const height = STAGE.height * (sprite.scale / 100);
  const width = source.width * height / source.height;
  return { x: spriteCenterX(sprite) - width / 2, y: STAGE.height - height + sprite.offsetY, width, height };
}

type Mask = { alpha: Uint8ClampedArray; width: number; height: number; left: number; top: number; right: number; bottom: number };
const masks = new WeakMap<AssetElement, Mask>();

/** A small alpha map, so people grab the figure rather than its empty margin. */
function spriteMask(image: AssetElement): Mask {
  const cached = masks.get(image);
  if (cached) return cached;
  const source = assetElementSize(image);
  const ratio = MASK_SIZE / Math.max(source.width, source.height);
  const width = Math.max(1, Math.round(source.width * ratio));
  const height = Math.max(1, Math.round(source.height * ratio));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0, width, height);
  const pixels = ctx.getImageData(0, 0, width, height).data;
  const alpha = new Uint8ClampedArray(width * height);
  let left = width, top = height, right = 0, bottom = 0;
  for (let index = 0; index < alpha.length; index += 1) {
    alpha[index] = pixels[index * 4 + 3];
    if (alpha[index] < 24) continue;
    const x = index % width;
    const y = Math.floor(index / width);
    left = Math.min(left, x); right = Math.max(right, x + 1);
    top = Math.min(top, y); bottom = Math.max(bottom, y + 1);
  }
  const mask = right > left
    ? { alpha, width, height, left, top, right, bottom }
    : { alpha: alpha.fill(255), width, height, left: 0, top: 0, right: width, bottom: height };
  masks.set(image, mask);
  return mask;
}

/** The visible figure on stage, cut off at the stage edges. */
export function figureRect(sprite: Placement, image: AssetElement): Rect {
  const rect = spriteRect(sprite, image);
  const mask = spriteMask(image);
  const from = sprite.flipX ? mask.width - mask.right : mask.left;
  const to = sprite.flipX ? mask.width - mask.left : mask.right;
  const x = Math.max(0, rect.x + rect.width * from / mask.width);
  const y = Math.max(0, rect.y + rect.height * mask.top / mask.height);
  return {
    x, y,
    width: Math.max(0, Math.min(STAGE.width, rect.x + rect.width * to / mask.width) - x),
    height: Math.max(0, Math.min(STAGE.height, rect.y + rect.height * mask.bottom / mask.height) - y),
  };
}

export function hitsFigure(sprite: Placement, image: AssetElement, x: number, y: number) {
  const rect = spriteRect(sprite, image);
  const mask = spriteMask(image);
  const across = (x - rect.x) / rect.width;
  const column = Math.floor((sprite.flipX ? 1 - across : across) * mask.width);
  const row = Math.floor((y - rect.y) / rect.height * mask.height);
  for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
    const cx = column + dx;
    const cy = row + dy;
    if (cx >= 0 && cy >= 0 && cx < mask.width && cy < mask.height && mask.alpha[cy * mask.width + cx] >= 24) return true;
  }
  return false;
}

/** Turns a dragged centre into an anchor and offset the sliders can express. */
export function placeSprite(current: SpriteInstance["position"], centerX: number, offsetY: number, snap: boolean) {
  const x = Math.round(Math.min(STAGE.width, Math.max(0, centerX)));
  const y = Math.round(Math.min(OFFSET_Y, Math.max(-OFFSET_Y, offsetY)));
  const floorY = snap && Math.abs(y) <= SNAP ? 0 : y;
  const positions = ["center", "left", "right"] as const;
  const anchor = snap ? positions.find((position) => Math.abs(SPRITE_ANCHORS[position] - x) <= SNAP) : undefined;
  if (anchor) return { position: anchor, offsetX: 0, offsetY: floorY, guideX: SPRITE_ANCHORS[anchor] };
  const position = [current, ...positions].find((name) => Math.abs(x - SPRITE_ANCHORS[name]) <= OFFSET_X)!;
  return { position, offsetX: Math.round(x - SPRITE_ANCHORS[position]), offsetY: floorY, guideX: undefined };
}
