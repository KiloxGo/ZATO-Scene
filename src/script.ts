import type { DialogueLine, Scene } from "./model";
import { cloneScene, makeId } from "./model";

/** Looks are keyed by sprite id; the corner portrait uses this reserved key. */
export const PORTRAIT_LOOK = "portrait";
export const CAST = ["阿莎雅", "玛丽娜", "伊拉", "瓦季姆", "托夏", "列夫"];

export function createLine(patch: Partial<DialogueLine> = {}): DialogueLine {
  return { id: makeId("line"), speaker: "", text: "", pause: 0, auto: false, looks: {}, ...patch };
}

/**
 * The first line lives in the scene's original dialogue/nameplate/sprite fields,
 * so works made before multi-line scenes need no migration. Later lines store
 * only what changes. Read and write through getLines/setLines, never directly.
 */
export function getLines(scene: Scene): DialogueLine[] {
  const looks: DialogueLine["looks"] = { [PORTRAIT_LOOK]: scene.portrait.assetId ?? null };
  scene.sprites.items.forEach((sprite) => { looks[sprite.id] = sprite.assetId ?? null; });
  return [{
    id: `${scene.id}:first`,
    speaker: scene.nameplate.enabled ? scene.nameplate.text : "",
    text: scene.dialogue.text,
    pause: scene.dialogue.pause,
    auto: scene.dialogue.auto,
    looks,
  }, ...scene.lines];
}

export function setLines(scene: Scene, lines: DialogueLine[]): Scene {
  const [first = createLine(), ...rest] = lines;
  const look = (key: string, current?: string) => key in first.looks ? first.looks[key] ?? undefined : current;
  return {
    ...scene,
    dialogue: { ...scene.dialogue, text: first.text, pause: first.pause, auto: first.auto },
    nameplate: { enabled: first.speaker !== "", text: first.speaker || scene.nameplate.text },
    sprites: { ...scene.sprites, items: scene.sprites.items.map((sprite) => ({ ...sprite, assetId: look(sprite.id, sprite.assetId) })) },
    portrait: { ...scene.portrait, assetId: look(PORTRAIT_LOOK, scene.portrait.assetId) },
    // The first line's synthetic id must not be stored on a line that moved down.
    lines: rest.map((line) => line.id.endsWith(":first") ? { ...line, id: makeId("line") } : line),
  };
}

/** The scene exactly as it appears on one line, with earlier looks carried forward. */
export function resolveLine(scene: Scene, index: number): Scene {
  if (scene.entryType === "episode" || index <= 0 || !scene.lines[index - 1]) return scene;
  const line = scene.lines[index - 1];
  const looks: DialogueLine["looks"] = {};
  scene.lines.slice(0, index).forEach((item) => Object.assign(looks, item.looks));
  return {
    ...scene,
    id: `${scene.id}#${index}`,
    dialogue: { ...scene.dialogue, text: line.text, pause: line.pause, auto: line.auto },
    nameplate: { enabled: line.speaker !== "", text: line.speaker },
    sprites: { ...scene.sprites, items: scene.sprites.items.map((sprite) => sprite.id in looks
      ? { ...sprite, assetId: looks[sprite.id] ?? undefined } : sprite) },
    portrait: PORTRAIT_LOOK in looks
      ? { ...scene.portrait, enabled: scene.portrait.enabled && looks[PORTRAIT_LOOK] !== null, assetId: looks[PORTRAIT_LOOK] ?? undefined }
      : scene.portrait,
    lines: [],
  };
}

/** The next scene: same place, same people as they last looked, nothing said yet. */
export function continueScene(scene: Scene, index: number): Scene {
  const last = cloneScene(resolveLine(scene, scene.lines.length), index);
  return {
    ...last,
    label: `场景 ${index}`,
    dialogue: { ...last.dialogue, enabled: true, text: "", pause: 0, auto: false },
    nameplate: { enabled: false, text: last.nameplate.text },
    // Resolving a line hides a portrait that has left; the new scene keeps the choice itself.
    portrait: { ...last.portrait, enabled: scene.portrait.enabled && Boolean(last.portrait.assetId) },
    lines: [],
  };
}

export function lineCount(scene: Scene) {
  return scene.entryType === "episode" || !scene.dialogue.enabled ? 1 : scene.lines.length + 1;
}

/** One flat scene per line: what the player and the HTML export step through. */
export function expandScenes(scenes: Scene[]): Scene[] {
  return scenes.flatMap((scene) => Array.from({ length: lineCount(scene) }, (_, index) => resolveLine(scene, index)));
}

/**
 * Split pasted prose into lines. "[名字] 台词" always names a speaker; "名字：台词"
 * only does so for a known or repeated name, so "他说：好" stays narration.
 */
export function parseScript(source: string, knownNames: Iterable<string> = []) {
  const rows = source.split(/\r?\n/).map((row) => row.trim()).filter(Boolean);
  const named = rows.map((row) => row.match(/^([^：:\s]{1,16})\s*[：:]\s*(.+)$/));
  const counts = new Map<string, number>();
  named.forEach((match) => { if (match) counts.set(match[1], (counts.get(match[1]) ?? 0) + 1); });
  const known = new Set([...CAST, "加林", ...knownNames]); // Vadim goes by his surname too.
  return rows.map((row, index) => {
    const bracketed = row.match(/^[[【]([^\]】]{1,16})[\]】]\s*[：:]?\s*(.+)$/);
    if (bracketed) return { speaker: bracketed[1].trim(), text: bracketed[2] };
    const match = named[index];
    if (match && (known.has(match[1]) || counts.get(match[1])! > 1)) return { speaker: match[1], text: match[2] };
    return { speaker: "", text: row };
  });
}
