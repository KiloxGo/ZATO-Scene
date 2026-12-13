import { EPISODE_TRANSITION_DURATION } from "./episodeTransition";
import type { Scene } from "./model";
import { expandScenes } from "./script";

/** A breath after an automatic line so its last words can still be read. */
export const AUTO_HOLD_MS = 900;
export const PACES = { quick: 0.6, normal: 1, slow: 1.7 };
export type Pace = keyof typeof PACES;

const HOLD_MS = 1000;
const HOLD_PER_CHARACTER_MS = 55;
const PICTURE_MS = 2600;
const ENDING_MS = 800;

export type Segment = { scene: Scene; startMs: number; durationMs: number };

const spokenLength = (scene: Scene) => scene.dialogue.enabled ? Array.from(scene.dialogue.text).length : 0;

/**
 * A video has nobody to click "next", so each line also needs time to be read.
 * The viewer has been reading along while it was typed; longer lines get more.
 */
export function buildTimeline(scenes: Scene[], pace: Pace): { segments: Segment[]; durationMs: number } {
  let startMs = 0;
  const segments = expandScenes(scenes).map((scene) => {
    let durationMs = EPISODE_TRANSITION_DURATION;
    if (scene.entryType !== "episode") {
      const length = spokenLength(scene);
      const pause = scene.dialogue.enabled ? scene.dialogue.pause * 1000 : 0;
      const hold = length === 0 ? PICTURE_MS * PACES[pace] : (HOLD_MS + length * HOLD_PER_CHARACTER_MS) * PACES[pace];
      durationMs = pause + length / scene.dialogue.charactersPerSecond * 1000 + (scene.dialogue.enabled && scene.dialogue.auto ? AUTO_HOLD_MS : hold);
    }
    const segment = { scene, startMs, durationMs };
    startMs += durationMs;
    return segment;
  });
  const last = segments.at(-1);
  if (last && last.scene.entryType !== "episode") { last.durationMs += ENDING_MS; startMs += ENDING_MS; }
  return { segments, durationMs: startMs };
}

export function visibleCharactersAt(scene: Scene, elapsedMs: number) {
  const elapsed = Math.max(0, elapsedMs / 1000 - scene.dialogue.pause);
  return Math.min(spokenLength(scene), Math.floor(elapsed * scene.dialogue.charactersPerSecond));
}
