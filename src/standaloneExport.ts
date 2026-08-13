import { STAGE } from "./model";
import type { AssetMap, StoryProject } from "./model";
import { EPISODE_TRANSITION_TIMING } from "./episodeTransition";
import { blobToDataUrl } from "./projectBundle";
import { renderEpisode, renderScene } from "./renderer";
import type { StoredAsset } from "./storage";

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
  return JSON.stringify(value).replace(/<\//g, "<\\/").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

export async function createStandaloneHtml(
  project: StoryProject,
  assets: AssetMap,
  assetRecords: StoredAsset[] = [],
) {
  const recordsById = new Map(assetRecords.map((asset) => [asset.id, asset]));
  const frames = project.scenes.map((scene) => {
    const canvas = document.createElement("canvas");
    canvas.width = STAGE.width;
    canvas.height = STAGE.height;
    const backgroundAsset = scene.background.assetId ? recordsById.get(scene.background.assetId) : undefined;
    const dynamicBackground = backgroundAsset?.mimeType === "image/gif" || backgroundAsset?.mimeType.startsWith("video/");
    if (scene.entryType === "episode" && scene.episode) renderEpisode(canvas, scene.episode);
    else renderScene(
      canvas,
      {
        ...scene,
        background: dynamicBackground ? { ...scene.background, enabled: false } : scene.background,
        snow: { ...scene.snow, enabled: false },
      },
      assets,
      { visibleCharacters: 0, timeMs: 0, transparentStage: dynamicBackground },
    );
    return {
      frame: canvas.toDataURL(dynamicBackground ? "image/png" : "image/jpeg", 0.92),
      backgroundAsset,
      dynamicBackground: Boolean(dynamicBackground),
    };
  });

  const dynamicSources = await Promise.all(frames.map(async ({ backgroundAsset, dynamicBackground }) => (
    dynamicBackground && backgroundAsset ? blobToDataUrl(backgroundAsset.blob) : undefined
  )));

  const payload = {
    title: project.title,
    episodeTransition: EPISODE_TRANSITION_TIMING,
    scenes: project.scenes.map((scene, index) => ({
      entryType: scene.entryType,
      frame: frames[index].frame,
      dynamicBackground: frames[index].dynamicBackground,
      mediaSource: dynamicSources[index],
      mediaType: frames[index].backgroundAsset?.mimeType,
      background: scene.background,
      dialogue: scene.dialogue,
      portrait: scene.portrait,
      snow: scene.snow,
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
#stage{position:relative;width:min(100vw,calc(100vh * 16 / 9));height:min(100vh,calc(100vw * 9 / 16));aspect-ratio:16/9;overflow:hidden;background:#000;cursor:pointer}
#mediaClip,#media,#mediaImage,#frame,#snow{position:absolute}#mediaClip{display:none;overflow:hidden;background:#000}#media,#mediaImage{display:none;inset:0;width:100%;height:100%;object-fit:cover;background:#000}#frame,#snow{z-index:2;inset:0;width:100%;height:100%}#frame{object-fit:contain}.text{position:absolute;z-index:3;white-space:pre-wrap;overflow-wrap:anywhere;color:#f0f0ed;pointer-events:none}
#toolbar{position:fixed;z-index:5;top:14px;right:16px;display:flex;gap:8px;opacity:.22;transition:opacity .15s}#toolbar:hover{opacity:1}
#toolbar button{padding:6px 9px;color:#bbb;border:1px solid #555;background:rgba(0,0,0,.78);font:12px SimSun,serif;cursor:pointer}
#end{position:absolute;z-index:4;inset:0;display:none;place-content:center;background:rgba(0,0,0,.92);font-size:30px;letter-spacing:.12em;text-align:center}
#end button{margin-top:24px;padding:10px 18px;color:#bbb;border:1px solid #666;background:#000;font:16px SimSun,serif;cursor:pointer}
</style>
</head>
<body>
<main id="stage" aria-label="${escapeHtml(project.title)}">
  <div id="mediaClip"><video id="media" muted loop playsinline></video><img id="mediaImage" alt=""></div>
  <img id="frame" alt="">
  <canvas id="snow" width="1280" height="720"></canvas>
  <div id="text" class="text"></div>
  <div id="end"><span>播放完毕</span><button id="restart">重新播放</button></div>
</main>
<div id="toolbar"><button id="fullscreen">全屏</button></div>
<script id="project-data" type="application/json">${safeScriptJson(payload)}</script>
<script>
const data=JSON.parse(document.getElementById('project-data').textContent);
const stage=document.getElementById('stage'),frame=document.getElementById('frame'),text=document.getElementById('text');
const mediaClip=document.getElementById('mediaClip'),media=document.getElementById('media'),mediaImage=document.getElementById('mediaImage');
const snow=document.getElementById('snow'),ctx=snow.getContext('2d'),end=document.getElementById('end');
let index=0,visible=0,complete=false,last=performance.now(),sceneStarted=last,snowLast=last,particles=[],transitionDone=false;
const chars=s=>Array.from(s||'');
const episodeDuration=Object.values(data.episodeTransition).reduce((total,duration)=>total+duration,0);
function episodeOpacity(elapsed){const {intro,fadeIn,hold,fadeOut}=data.episodeTransition;if(elapsed<=intro)return 0;if(elapsed<intro+fadeIn)return(elapsed-intro)/fadeIn;if(elapsed<intro+fadeIn+hold)return 1;if(elapsed<intro+fadeIn+hold+fadeOut)return 1-(elapsed-intro-fadeIn-hold)/fadeOut;return 0}
function seeded(seed){let v=seed>>>0;return()=>{v+=0x6d2b79f5;let t=v;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296}}
function prepareSnow(scene){particles=[];if(!scene.snow.enabled)return;const r=seeded(121231+index),count=Math.round(scene.snow.density*1.35);for(let i=0;i<count;i++)particles.push({x:r()*1280,y:r()*720,p:r()*Math.PI*2,s:(18+r()*38)*(scene.snow.speed/35),z:(.8+r()*1.4)*scene.snow.size,a:.52+r()*.46})}
function hideMedia(){media.pause();media.removeAttribute('src');media.load();media.style.display='none';mediaImage.removeAttribute('src');mediaImage.style.display='none';mediaClip.style.display='none'}
function placeMedia(element,scene){const framed=scene.background.layout==='framed';mediaClip.style.display='block';mediaClip.style.left=(framed?150/1280*100:0)+'%';mediaClip.style.top=(framed?91/720*100:0)+'%';mediaClip.style.width=(framed?980/1280*100:100)+'%';mediaClip.style.height=(framed?406/720*100:100)+'%';element.style.objectPosition=scene.background.processing.cropX+'% '+scene.background.processing.cropY+'%';element.style.transform='scale('+(scene.background.processing.zoom/100)+')'}
function showScene(){const scene=data.scenes[index];hideMedia();if(scene.dynamicBackground&&scene.mediaSource){const element=scene.mediaType.startsWith('video/')?media:mediaImage;element.src=scene.mediaSource;element.style.display='block';placeMedia(element,scene);if(element===media)media.play().catch(()=>{})}frame.src=scene.frame;frame.style.opacity=scene.entryType==='episode'?'0':'1';visible=0;complete=!scene.dialogue.enabled;last=performance.now();sceneStarted=last;snowLast=last;transitionDone=false;text.textContent='';text.style.display=scene.entryType==='episode'||!scene.dialogue.enabled?'none':'block';text.style.left=(266/1280*100)+'%';text.style.top=((scene.dialogue.y+43)/720*100)+'%';text.style.width=((980-232-(scene.portrait.enabled?scene.portrait.size+40:0))/1280*100)+'%';text.style.fontSize='min('+(scene.dialogue.size/1280*100)+'vw,'+(scene.dialogue.size/720*100)+'vh)';text.style.lineHeight='1.55';prepareSnow(scene)}
function nextScene(){if(index<data.scenes.length-1){index++;showScene();return}end.style.display='grid'}
function advance(){const scene=data.scenes[index],all=chars(scene.dialogue.text);if(scene.entryType==='episode'){nextScene();return}if(scene.dialogue.enabled&&visible<all.length){visible=all.length;text.textContent=all.join('');complete=true;return}nextScene()}
function draw(now){const scene=data.scenes[index],snowDelta=(now-snowLast)/1000;snowLast=now;if(scene.entryType==='episode'){const elapsed=now-sceneStarted;frame.style.opacity=String(episodeOpacity(elapsed));if(elapsed>=episodeDuration&&!transitionDone){transitionDone=true;nextScene();requestAnimationFrame(draw);return}}else if(scene.dialogue.enabled&&!complete){const all=chars(scene.dialogue.text);visible=Math.min(all.length,visible+(now-last)/1000*scene.dialogue.charactersPerSecond);last=now;text.textContent=all.slice(0,Math.floor(visible)).join('');if(visible>=all.length)complete=true}ctx.clearRect(0,0,1280,720);if(scene.snow.enabled){ctx.fillStyle=scene.snow.color;for(const p of particles){p.y=(p.y+snowDelta*p.s)%750;const x=p.x+Math.sin(now/1000*.65+p.p)*scene.snow.drift;ctx.globalAlpha=p.a;ctx.save();ctx.translate(x,p.y-15);ctx.rotate(Math.PI/4);ctx.fillRect(-p.z/2,-p.z/2,p.z,p.z);ctx.restore()}ctx.globalAlpha=1}requestAnimationFrame(draw)}
stage.addEventListener('click',e=>{if(e.target.closest('button'))return;advance()});
document.addEventListener('keydown',e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();advance()}});
document.getElementById('fullscreen').onclick=()=>document.fullscreenElement?document.exitFullscreen():stage.requestFullscreen();
document.getElementById('restart').onclick=e=>{e.stopPropagation();index=0;end.style.display='none';showScene()};
showScene();requestAnimationFrame(draw);
</script>
</body>
</html>`;
}
