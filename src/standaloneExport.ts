import { BG_FRAME, PLAYBACK_SCALE, STAGE } from "./model";
import type { AssetMap, Scene, StoryProject } from "./model";
import { EPISODE_TRANSITION_TIMING } from "./episodeTransition";
import { blobToDataUrl } from "./projectBundle";
import { renderEpisode, renderScene } from "./renderer";
import { expandScenes } from "./script";
import type { StoredAsset } from "./storage";
import paintingSource from "./playbackPainting.js?raw";
import playerSource from "./standalonePlayer.js?raw";
import textSource from "./playbackText.js?raw";
import playbackStyles from "./playback.css?raw";

export type StandaloneScene = Pick<Scene, "entryType" | "background" | "dialogue" | "portrait" | "menu" | "snow"> & {
  /** Indexes into StandaloneData.images; lines that look alike share a picture. */
  frame: number;
  foreground?: number;
  dynamicBackground: boolean;
  mediaId?: string;
  mediaType?: string;
};

export type StandaloneData = {
  title: string;
  stage: { x: number; y: number; width: number; height: number };
  backgroundFrame: typeof BG_FRAME;
  mediaSources: Record<string, string>;
  episodeTransition: typeof EPISODE_TRANSITION_TIMING;
  images: string[];
  scenes: StandaloneScene[];
};

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]!);
}

function safeScriptJson(value: unknown) {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

export async function createStandaloneHtml(
  project: StoryProject,
  assets: AssetMap,
  assetRecords: StoredAsset[] = [],
) {
  const recordsById = new Map(assetRecords.map((asset) => [asset.id, asset]));
  const scenes = expandScenes(project.scenes);
  const images: string[] = [];
  const imageIndexes = new Map<string, number>();
  const picture = (key: unknown, paint: (canvas: HTMLCanvasElement) => void) => {
    const id = JSON.stringify(key);
    const existing = imageIndexes.get(id);
    if (existing !== undefined) return existing;
    const canvas = document.createElement("canvas");
    canvas.width = STAGE.width * PLAYBACK_SCALE;
    canvas.height = STAGE.height * PLAYBACK_SCALE;
    paint(canvas);
    imageIndexes.set(id, images.length);
    return images.push(canvas.toDataURL("image/png")) - 1;
  };
  const frames = scenes.map((scene) => {
    const backgroundAsset = scene.background.assetId ? recordsById.get(scene.background.assetId) : undefined;
    const dynamicBackground = Boolean(scene.entryType !== "episode" && scene.background.enabled
      && (backgroundAsset?.mimeType === "image/gif" || backgroundAsset?.mimeType.startsWith("video/")));
    const isEpisode = scene.entryType === "episode" && scene.episode;
    const frame = isEpisode
      ? picture(["episode", isEpisode], (canvas) => renderEpisode(canvas, isEpisode))
      : picture(["base", scene.background, scene.date, scene.sprites], (canvas) => renderScene(
        canvas,
        { ...scene, snow: { ...scene.snow, enabled: false } },
        dynamicBackground ? new Map([...assets].filter(([id]) => id !== scene.background.assetId)) : assets,
        { layer: "base", transparentStage: dynamicBackground },
      ));
    let foreground: number | undefined;
    if (!isEpisode && scene.dialogue.enabled) {
      foreground = picture(["dialogue", scene.dialogue.y, scene.nameplate.enabled && scene.nameplate.text, scene.portrait.enabled && scene.portrait], (canvas) => renderScene(canvas, { ...scene, menu: { enabled: false } }, assets, {
        layer: "dialogue", visibleCharacters: 0, transparentStage: true,
      }));
    }
    return { frame, foreground, backgroundAsset, dynamicBackground };
  });

  const mediaSources: Record<string, string> = Object.create(null);
  for (const { backgroundAsset, dynamicBackground } of frames) {
    if (dynamicBackground && backgroundAsset && !mediaSources[backgroundAsset.id]) {
      mediaSources[backgroundAsset.id] = await blobToDataUrl(backgroundAsset.blob);
    }
  }

  const payload: StandaloneData = {
    title: project.title,
    stage: { x: 0, y: 0, ...STAGE },
    backgroundFrame: BG_FRAME,
    mediaSources,
    episodeTransition: EPISODE_TRANSITION_TIMING,
    images,
    scenes: scenes.map((scene, index) => ({
      entryType: scene.entryType,
      frame: frames[index].frame,
      foreground: frames[index].foreground,
      dynamicBackground: frames[index].dynamicBackground,
      mediaId: frames[index].dynamicBackground ? frames[index].backgroundAsset?.id : undefined,
      mediaType: frames[index].backgroundAsset?.mimeType,
      background: scene.background,
      dialogue: scene.dialogue,
      portrait: scene.portrait,
      snow: scene.snow,
      menu: scene.menu,
    })),
  };

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(project.title || "ZATO 作品")}</title>
<style>
*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#000;color:#f0f0ed}
body{display:grid;place-items:center;font-family:SimSun,"Songti SC",serif}
${playbackStyles}
#mediaClip,#media,#mediaImage,#frame{position:absolute}#mediaClip{display:none;overflow:hidden;background:#000}#media,#mediaImage{display:none;inset:0;width:100%;height:100%;object-fit:cover;background:#000}#frame{z-index:2;inset:0;width:100%;height:100%}
#status{position:absolute;z-index:3;inset:0;display:grid;place-content:center;pointer-events:none;font-size:16px}#status:empty{display:none}
#toolbar{position:fixed;z-index:5;top:14px;right:16px;display:flex;gap:8px;opacity:.22;transition:opacity .15s}#toolbar:hover,#toolbar:focus-within{opacity:1}@media(pointer:coarse){#toolbar{opacity:1}#toolbar button{min-height:44px}}
#toolbar button{padding:6px 9px;color:#bbb;border:1px solid #555;background:rgba(0,0,0,.78);font:12px SimSun,serif;cursor:pointer}
#end{position:absolute;z-index:4;inset:0;display:none;place-content:center;background:rgba(0,0,0,.92);font-size:30px;letter-spacing:.12em;text-align:center}
#end button{margin-top:24px;padding:10px 18px;color:#bbb;border:1px solid #666;background:#000;font:16px SimSun,serif;cursor:pointer}
</style>
</head>
<body>
<main id="stage" class="playback-stage" aria-label="${escapeHtml(project.title)}">
  <div id="mediaClip"><video id="media" muted loop playsinline></video><img id="mediaImage" alt=""></div>
  <canvas id="frame" width="${STAGE.width * PLAYBACK_SCALE}" height="${STAGE.height * PLAYBACK_SCALE}" aria-label="作品播放画面"></canvas>
  <div id="text" class="playback-text" aria-label="场景对话"></div>
  <div id="status" role="status"></div>
  <div id="end"><span>播放完毕</span><button id="restart">重新播放</button></div>
</main>
<div id="toolbar"><button id="fullscreen">全屏</button></div>
<script id="project-data" type="application/json">${safeScriptJson(payload)}</script>
<script>
${paintingSource.replace(/^export /gm, "")}
${textSource.replace(/^export /gm, "")}
${playerSource.replace(/^export /gm, "")}
startStandalonePlayer(JSON.parse(document.getElementById('project-data').textContent), { drawCover, drawSnow, drawBottomMenu }, { layoutPlaybackText, updatePlaybackText });
</script>
</body>
</html>`;
}
