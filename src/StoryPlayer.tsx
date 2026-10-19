import { useCallback, useEffect, useRef, useState } from "react";
import { EPISODE_TRANSITION_DURATION, episodeTitleOpacity } from "./episodeTransition";
import type { AssetMap, StoryProject } from "./model";
import { PLAYBACK_SCALE, STAGE, isDynamicAsset } from "./model";
import { renderEpisode, renderScene } from "./renderer";
import { sceneAssetIds } from "./assetLibrary";
import { layoutPlaybackText, updatePlaybackText } from "./playbackText.js";
import "./playback.css";

type StoryPlayerProps = {
  project: StoryProject;
  assets: AssetMap;
  onClose: () => void;
  loadAssets: (ids: Iterable<string>) => Promise<AssetMap>;
};

export function StoryPlayer({ project, assets, onClose, loadAssets }: StoryPlayerProps) {
  const { title, scenes } = project;
  const [sceneIndex, setSceneIndex] = useState(0);
  const [forcedComplete, setForcedComplete] = useState(false);
  const [ended, setEnded] = useState(false);
  const [readySceneId, setReadySceneId] = useState("");
  const [loadError, setLoadError] = useState("");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<HTMLDivElement>(null);
  const startedAtRef = useRef(0);
  const visibleRef = useRef(0);
  const transitionCompleteRef = useRef(false);
  const scene = scenes[sceneIndex];

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    playerRef.current?.focus();
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = overflow; previous?.focus(); };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void loadAssets(sceneAssetIds(scene)).then(() => {
      if (!cancelled) { startedAtRef.current = 0; setReadySceneId(scene.id); setLoadError(""); }
    }).catch((error: Error) => { if (!cancelled) setLoadError(error.message); });
    return () => { cancelled = true; };
  }, [scene, loadAssets]);

  useEffect(() => {
    const sync = () => assets.forEach((element, id) => {
      if (!(element instanceof HTMLVideoElement)) return;
      if (!ended && !document.hidden && scene.background.enabled && id === scene.background.assetId) void element.play().catch(() => undefined);
      else element.pause();
    });
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => { document.removeEventListener("visibilitychange", sync); assets.forEach((element) => { if (element instanceof HTMLVideoElement) element.pause(); }); };
  }, [scene, assets, ended]);

  const moveToNextScene = useCallback(() => {
    startedAtRef.current = 0;
    visibleRef.current = 0;
    setForcedComplete(false);
    if (sceneIndex < scenes.length - 1) {
      setSceneIndex((index) => index + 1);
      return;
    }
    setEnded(true);
  }, [sceneIndex, scenes.length]);

  useEffect(() => {
    transitionCompleteRef.current = false;
  }, [sceneIndex]);

  useEffect(() => {
    if (!scene || ended || readySceneId !== scene.id) return;
    let frame = 0;
    let painted = false;
    const dynamic = scene.snow.enabled || (scene.background.enabled && isDynamicAsset(assets.get(scene.background.assetId ?? "")));
    if (textRef.current) layoutPlaybackText(textRef.current, scene);
    const draw = (time: number) => {
      if (startedAtRef.current === 0) startedAtRef.current = time;
      if (canvasRef.current) {
        if (scene.entryType === "episode" && scene.episode) {
          renderEpisode(canvasRef.current, scene.episode);
          const elapsedMs = time - startedAtRef.current;
          const opacity = episodeTitleOpacity(elapsedMs);
          if (opacity < 1) {
            const context = canvasRef.current.getContext("2d");
            if (context) {
              context.save();
              context.fillStyle = `rgba(0, 0, 0, ${1 - opacity})`;
              context.fillRect(0, 0, STAGE.width, STAGE.height);
              context.restore();
            }
          }
          if (elapsedMs >= EPISODE_TRANSITION_DURATION && !transitionCompleteRef.current) {
            transitionCompleteRef.current = true;
            moveToNextScene();
            return;
          }
        } else {
          const total = scene.dialogue.enabled ? Array.from(scene.dialogue.text).length : 0;
          const elapsed = (time - startedAtRef.current) / 1000;
          visibleRef.current = forcedComplete
            ? total
            : Math.min(total, Math.floor(elapsed * scene.dialogue.charactersPerSecond));
          if (!painted || dynamic) {
            renderScene(canvasRef.current, scene, assets, { visibleCharacters: 0, timeMs: time });
            painted = true;
          }
          if (textRef.current) updatePlaybackText(textRef.current, scene.dialogue.text, visibleRef.current);
        }
      }
      const total = scene.dialogue.enabled ? Array.from(scene.dialogue.text).length : 0;
      if (scene.entryType === "episode" || dynamic || visibleRef.current < total) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [assets, ended, forcedComplete, moveToNextScene, scene, readySceneId]);

  const advance = () => {
    if (!scene || ended || readySceneId !== scene.id) return;
    if (scene.entryType === "episode") {
      moveToNextScene();
      return;
    }
    const total = scene.dialogue.enabled ? Array.from(scene.dialogue.text).length : 0;
    if (visibleRef.current < total) {
      setForcedComplete(true);
      return;
    }
    moveToNextScene();
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.target instanceof Element && event.target.closest("button")) return;
      if (event.key === " " || event.key === "Enter") {
        event.preventDefault();
        advance();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const enterFullscreen = async () => {
    try {
      if (!document.fullscreenElement) await playerRef.current?.requestFullscreen?.();
      else await document.exitFullscreen?.();
    } catch { /* The fitted player remains usable if fullscreen is unavailable. */ }
  };

  const restart = () => {
    setEnded(false);
    setForcedComplete(false);
    setSceneIndex(0);
    startedAtRef.current = 0;
    visibleRef.current = 0;
    transitionCompleteRef.current = false;
  };

  return (
    <div ref={playerRef} className="story-player" role="dialog" aria-modal="true" tabIndex={-1} aria-label={`${title} 播放器`}>
      <div className="playback-stage">
        <canvas
          ref={canvasRef}
          width={STAGE.width * PLAYBACK_SCALE}
          height={STAGE.height * PLAYBACK_SCALE}
          onClick={advance}
          aria-label="作品播放画面"
        />
        <div key={scene.id} ref={textRef} className="playback-text" hidden={ended || readySceneId !== scene.id} aria-label="场景对话" />
      </div>
      {(readySceneId !== scene.id || loadError) && <p className="player-loading" role="status">{loadError || "正在载入场景…"}</p>}
      <div className="player-toolbar">
        <span>{title} · {sceneIndex + 1}/{scenes.length}</span>
        <button onClick={enterFullscreen}>全屏</button>
        <button onClick={onClose}>退出</button>
      </div>
      {ended && (
        <div className="player-ended">
          <p>播放完毕</p>
          <button onClick={restart}>重新播放</button>
          <button onClick={onClose}>返回编辑</button>
        </div>
      )}
    </div>
  );
}
