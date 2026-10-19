import { useRef } from "react";
import { PLAYBACK_SCALE, STAGE } from "../model";
import type { AssetMap, EpisodeState, Mode, Scene } from "../model";
import { useCanvasPreview } from "../useCanvasPreview";
import { Modal } from "./Modal";

export function Preview({ scene, mode, episode, assets, onClose }: {
  scene: Scene; mode: Mode; episode: EpisodeState; assets: AssetMap; onClose: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useCanvasPreview(ref, scene, mode, episode, assets);
  return <Modal title="画面预览" onClose={onClose} className="preview-modal"><div className="large-preview"><canvas ref={ref} width={STAGE.width * PLAYBACK_SCALE} height={STAGE.height * PLAYBACK_SCALE} aria-label="放大的作品画面" /></div><p className="modal-footnote">1280 × 720 · 预览支持双指缩放，关闭后继续编辑。</p></Modal>;
}
