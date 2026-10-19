import { useEffect } from "react";
import type { RefObject } from "react";
import type { AssetMap, EpisodeState, Mode, Scene } from "./model";
import { isDynamicAsset } from "./model";
import { renderEpisode, renderScene } from "./renderer";

export function useCanvasPreview(ref: RefObject<HTMLCanvasElement | null>, scene: Scene, mode: Mode, episode: EpisodeState, assets: AssetMap, fontReady = true, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    let frame = 0;
    const dynamic = mode === "dialogue" && (scene.snow.enabled || (scene.background.enabled && isDynamicAsset(assets.get(scene.background.assetId ?? ""))));
    const draw = (time: number) => {
      if (!ref.current || document.hidden) return;
      if (mode === "episode") renderEpisode(ref.current, episode);
      else renderScene(ref.current, scene, assets, { timeMs: time });
      if (dynamic) frame = requestAnimationFrame(draw);
    };
    const resume = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(draw); };
    resume();
    document.addEventListener("visibilitychange", resume);
    return () => { cancelAnimationFrame(frame); document.removeEventListener("visibilitychange", resume); };
  }, [ref, scene, mode, episode, assets, fontReady, enabled]);
}
