import { useCallback, useEffect, useRef, useState } from "react";
import { EPISODE_TRANSITION_DURATION, episodeTitleOpacity } from "./episodeTransition";
import type { AssetMap, StoryProject } from "./model";
import { STAGE } from "./model";
import { renderEpisode, renderScene } from "./renderer";

type StoryPlayerProps = {
  project: StoryProject;
  assets: AssetMap;
  onClose: () => void;
};

export function StoryPlayer({ project, assets, onClose }: StoryPlayerProps) {
  const { title, scenes } = project;
  const [sceneIndex, setSceneIndex] = useState(0);
  const [forcedComplete, setForcedComplete] = useState(false);
  const [ended, setEnded] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const playerRef = useRef<HTMLDivElement>(null);
  const startedAtRef = useRef(0);
  const visibleRef = useRef(0);
  const transitionCompleteRef = useRef(false);
  const scene = scenes[sceneIndex];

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
    if (!scene || ended) return;
    let frame = 0;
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
          renderScene(canvasRef.current, scene, assets, {
            visibleCharacters: visibleRef.current,
            timeMs: time,
          });
        }
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [assets, ended, forcedComplete, moveToNextScene, scene]);

  const advance = () => {
    if (!scene || ended) return;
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
      if (event.key === " " || event.key === "Enter") {
        event.preventDefault();
        advance();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const enterFullscreen = async () => {
    if (!document.fullscreenElement) await playerRef.current?.requestFullscreen();
    else await document.exitFullscreen();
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
    <div ref={playerRef} className="story-player" role="dialog" aria-label={`${title} 播放器`}>
      <canvas
        ref={canvasRef}
        width={STAGE.width}
        height={STAGE.height}
        onClick={advance}
        aria-label="作品播放画面"
      />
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
