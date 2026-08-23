import assert from "node:assert/strict";
import { access, readFile, readdir } from "node:fs/promises";
import test from "node:test";

test("builds a self-contained static site", async () => {
  const html = await readFile(new URL("../dist/index.html", import.meta.url), "utf8");
  assert.match(html, /Z\.A\.T\.O\. Game Scene Generator/);
  assert.match(html, /<script[^>]+src="\/assets\//);
  assert.doesNotMatch(html, /vinext|wrangler|cloudflare/i);
  await access(new URL("../dist/CNAME", import.meta.url));
  assert.equal((await readFile(new URL("../dist/CNAME", import.meta.url), "utf8")).trim(), "zato.kilox.top");
});

test("keeps the editor local-first and exportable", async () => {
  const app = await readFile(new URL("../src/App.tsx", import.meta.url), "utf8");
  const model = await readFile(new URL("../src/model.ts", import.meta.url), "utf8");
  const storage = await readFile(new URL("../src/storage.ts", import.meta.url), "utf8");
  const player = await readFile(new URL("../src/StoryPlayer.tsx", import.meta.url), "utf8");
  const bundle = await readFile(new URL("../src/projectBundle.ts", import.meta.url), "utf8");
  const standalone = await readFile(new URL("../src/standaloneExport.ts", import.meta.url), "utf8");
  assert.match(app, /canvas\.toDataURL\("image\/png"\)/);
  assert.match(app, /localStorage\.setItem/);
  assert.match(model, /type Mode = "episode" \| "dialogue"/);
  assert.match(app, /exportTransparentEpisode/);
  assert.match(app, /image\/png,image\/jpeg,image\/webp/);
  assert.match(storage, /indexedDB\.open/);
  assert.match(player, /charactersPerSecond/);
  assert.match(player, /requestFullscreen/);
  assert.match(model, /treatment: "original" \| "processed"/);
  assert.match(model, /snow: SnowComponent/);
  assert.match(storage, /saveStoredAssets/);
  assert.match(bundle, /zato-story-project/);
  assert.match(bundle, /blobToDataUrl/);
  assert.doesNotMatch(model, /soundEffect|BgmComponent/);
  assert.doesNotMatch(app, /背景音乐|场景音效|kind="audio"/);
  assert.match(standalone, /createStandaloneHtml/);
  assert.match(standalone, /requestFullscreen/);
});

test("keeps component switches stable around translation extensions", async () => {
  const app = await readFile(new URL("../src/App.tsx", import.meta.url), "utf8");
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const main = await readFile(new URL("../src/main.tsx", import.meta.url), "utf8");
  const model = await readFile(new URL("../src/model.ts", import.meta.url), "utf8");
  const styles = await readFile(new URL("../src/styles.css", import.meta.url), "utf8");
  assert.match(html, /name="google" content="notranslate"/);
  assert.match(html, /<body class="notranslate" translate="no">/);
  assert.match(app, /className="game-shell notranslate" translate="no"/);
  assert.match(app, /className="component-section-body" hidden={!enabled}/);
  assert.match(app, /data-state={enabled \? "开" : "关"}/);
  assert.match(app, /role="switch"/);
  for (const component of ["background", "date", "sprites", "portrait", "nameplate", "dialogue", "snow", "menu"]) {
    assert.match(app, new RegExp(`toggleSceneComponent\\("${component}", enabled\\)`));
  }
  assert.doesNotMatch(app, /patchSceneComponent\("(?:background|date|sprites|portrait|nameplate|dialogue|snow|menu)", \{ enabled \}\)/);
  assert.match(styles, /\.component-section-body\[hidden\]/);
  assert.match(main, /class AppErrorBoundary/);
  assert.match(model, /export function normalizeScene/);
  assert.match(model, /export function setComponentEnabled/);
});

test("crops framed original backgrounds only once", async () => {
  const preparation = await readFile(new URL("../src/assetPreparation.ts", import.meta.url), "utf8");
  const app = await readFile(new URL("../src/App.tsx", import.meta.url), "utf8");
  assert.match(preparation, /image\.naturalWidth !== STAGE\.width/);
  assert.match(preparation, /BG_FRAME\.x/);
  assert.match(preparation, /asset\.name\.startsWith\("\[原作\] 背景 -"\)/);
  assert.match(app, /asset\.kind === "background" && asset\.group === "背景"/);
});

test("anchors sprites to the stage floor behind the dialogue box", async () => {
  const renderer = await readFile(new URL("../src/renderer.ts", import.meta.url), "utf8");
  assert.match(renderer, /const targetHeight = STAGE\.height \* \(component\.scale \/ 100\)/);
  assert.match(renderer, /const bottom = STAGE\.height/);
  assert.doesNotMatch(renderer, /scene\.dialogue\.y \+ 8/);
});

test("supports ordered multi-sprite layers and migrates legacy scenes", async () => {
  const app = await readFile(new URL("../src/App.tsx", import.meta.url), "utf8");
  const model = await readFile(new URL("../src/model.ts", import.meta.url), "utf8");
  const renderer = await readFile(new URL("../src/renderer.ts", import.meta.url), "utf8");
  const bundle = await readFile(new URL("../src/projectBundle.ts", import.meta.url), "utf8");
  assert.match(model, /sprites: SpritesComponent/);
  assert.match(model, /items: SpriteInstance\[\]/);
  assert.match(model, /legacySprite/);
  assert.match(model, /export function createSpriteInstance/);
  assert.match(app, /＋ 添加立绘/);
  assert.match(app, /moveSprite/);
  assert.match(app, /removeSprite/);
  assert.match(app, /水平微调/);
  assert.match(renderer, /scene\.sprites\.items\.forEach/);
  assert.match(bundle, /scene\.sprites\.items\.forEach/);
});

test("keeps original assets separate and original CGs unprocessed", async () => {
  const app = await readFile(new URL("../src/App.tsx", import.meta.url), "utf8");
  const storage = await readFile(new URL("../src/storage.ts", import.meta.url), "utf8");
  assert.match(app, /!isOriginalStoredAsset\(asset\)/);
  assert.match(app, /function preserveOriginalCgTreatment/);
  assert.match(app, /原作 CG 保留原图，不参与色彩处理/);
  assert.match(app, /<details className="settings-disclosure">/);
  assert.doesNotMatch(app, /placeholder="搜索素材"/);
  assert.match(storage, /export function isOriginalCgAsset/);
});

test("clips original framed images and supports chapter entries in the horizontal sequence", async () => {
  const app = await readFile(new URL("../src/App.tsx", import.meta.url), "utf8");
  const model = await readFile(new URL("../src/model.ts", import.meta.url), "utf8");
  const renderer = await readFile(new URL("../src/renderer.ts", import.meta.url), "utf8");
  const player = await readFile(new URL("../src/StoryPlayer.tsx", import.meta.url), "utf8");
  const styles = await readFile(new URL("../src/styles.css", import.meta.url), "utf8");
  assert.match(renderer, /ctx\.rect\(frame\.x, frame\.y, frame\.width, frame\.height\)/);
  assert.match(renderer, /ctx\.clip\(\)/);
  assert.match(model, /export function createEpisodeEntry/);
  assert.match(app, /addEpisodeEntry/);
  assert.match(app, /将章节标题添加到作品/);
  assert.match(app, /<section className="scene-timeline">/);
  assert.match(styles, /overflow-x: auto/);
  assert.match(player, /renderEpisode\(canvasRef\.current, scene\.episode\)/);
});

test("starts with an empty sequence while keeping an editable draft", async () => {
  const app = await readFile(new URL("../src/App.tsx", import.meta.url), "utf8");
  const model = await readFile(new URL("../src/model.ts", import.meta.url), "utf8");
  const bundle = await readFile(new URL("../src/projectBundle.ts", import.meta.url), "utf8");
  const styles = await readFile(new URL("../src/styles.css", import.meta.url), "utf8");
  assert.match(model, /scenes: \[\]/);
  assert.match(model, /treatment: "original"/);
  assert.match(app, /const \[draftScene, setDraftScene\]/);
  assert.match(app, /场景序列为空/);
  assert.doesNotMatch(app, /编辑当前草稿后/);
  assert.match(app, /disabled=\{!activeEntryIsStored\}/);
  assert.match(app, /disabled=\{project\.scenes\.length === 0\}/);
  assert.doesNotMatch(bundle, /工程中没有场景/);
  assert.match(styles, /border-bottom: 1px solid rgba\(237, 237, 235, 0\.86\)/);
  assert.match(styles, /\.settings-section h2[\s\S]*font-size: clamp\(25px/);
  assert.match(styles, /\.plain-field > span[\s\S]*font-size: 13px/);
});

test("plays chapter cards through an automatic black fade transition", async () => {
  const player = await readFile(new URL("../src/StoryPlayer.tsx", import.meta.url), "utf8");
  const transition = await readFile(new URL("../src/episodeTransition.ts", import.meta.url), "utf8");
  const standalone = await readFile(new URL("../src/standaloneExport.ts", import.meta.url), "utf8");
  assert.match(transition, /intro: 600/);
  assert.match(transition, /fadeIn: 700/);
  assert.match(transition, /fadeOut: 700/);
  assert.match(player, /episodeTitleOpacity/);
  assert.match(player, /EPISODE_TRANSITION_DURATION/);
  assert.match(player, /fillStyle = `rgba\(0, 0, 0,/);
  assert.match(standalone, /episodeTransition: EPISODE_TRANSITION_TIMING/);
  assert.match(standalone, /scene\.entryType==='episode'/);
});

test("supports unprocessed GIF and video backgrounds in the browser and standalone player", async () => {
  const app = await readFile(new URL("../src/App.tsx", import.meta.url), "utf8");
  const model = await readFile(new URL("../src/model.ts", import.meta.url), "utf8");
  const renderer = await readFile(new URL("../src/renderer.ts", import.meta.url), "utf8");
  const standalone = await readFile(new URL("../src/standaloneExport.ts", import.meta.url), "utf8");
  assert.match(app, /image\/gif,video\/mp4,video\/webm,video\/ogg/);
  assert.match(app, /document\.createElement\("video"\)/);
  assert.match(app, /video\.className = "runtime-media-element"/);
  assert.match(app, /document\.body\.append\(video\)/);
  assert.match(app, /asset\.element\.pause\(\)/);
  assert.match(app, /asset\.element\.remove\(\)/);
  assert.match(app, /GIF \/ 视频背景保留原始动态画面，不参与色彩处理/);
  assert.match(model, /HTMLImageElement \| HTMLVideoElement/);
  assert.match(renderer, /isDynamicAsset\(image\) \|\| scene\.background\.processing\.treatment === "original"/);
  assert.match(standalone, /blobToDataUrl\(backgroundAsset\.blob\)/);
  assert.match(standalone, /<div id="mediaClip"><video id="media" muted loop playsinline>/);
  assert.match(standalone, /dynamicBackground/);
});

test("emits application assets", async () => {
  const assets = await readdir(new URL("../dist/assets", import.meta.url));
  assert.ok(assets.some((name) => name.endsWith(".js")));
  assert.ok(assets.some((name) => name.endsWith(".css")));
  await access(new URL("../dist/brand/zato-game-scene-generator.png", import.meta.url));
  await access(new URL("../dist/fonts/zato-cour.ttf", import.meta.url));
});

test("ships the original asset catalog", async () => {
  const manifest = JSON.parse(await readFile(new URL("../public/original-assets/manifest.json", import.meta.url), "utf8"));
  assert.ok(manifest.assets.length >= 300);
  assert.ok(manifest.assets.some((asset) => asset.kind === "background"));
  assert.ok(manifest.assets.some((asset) => asset.kind === "sprite"));
  assert.ok(manifest.assets.some((asset) => asset.kind === "portrait"));
  const sample = manifest.assets[0].url.replace(/^\//, "");
  await access(new URL(`../public/${sample}`, import.meta.url));
  await access(new URL(`../dist/${sample}`, import.meta.url));
});
