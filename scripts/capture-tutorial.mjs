import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

// Capture in disposable browser contexts; the user's browser storage is untouched.
// Run against a local Vite dev server so fixtures use the application's real model.
const baseURL = process.env.TUTORIAL_BASE_URL ?? "http://127.0.0.1:3000";
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHROMIUM_CHANNEL });
const destination = new URL("../public/tutorial/", import.meta.url);

async function seed(page) {
  await page.goto(`${baseURL}/original-assets/manifest.json`);
  await page.evaluate(async () => {
    const { createProject, createScene, createEpisodeEntry, createSpriteInstance, DEFAULT_EPISODE, cloneScene } = await import("/src/model.ts");
    const { saveProjectWithAssets } = await import("/src/storage.ts");
    const { cropOriginalBackgroundFrame } = await import("/src/assetPreparation.ts");
    const background = await cropOriginalBackgroundFrame(await (await fetch("/original-assets/bgs/street.png")).blob());
    const sprite = await (await fetch("/original-assets/sprites/marina/uniform/muneutral.png")).blob();
    const scene = createScene(2);
    scene.label = "街道上的对话";
    scene.background.assetId = "tutorial-background";
    scene.sprites = { enabled: true, items: [{ ...createSpriteInstance(), assetId: "tutorial-sprite", label: "玛丽娜" }] };
    scene.nameplate = { enabled: true, text: "玛丽娜" };
    scene.dialogue.text = "从这里开始，写下属于你的故事。";
    const next = cloneScene(scene, 3);
    next.label = "下一句对话";
    next.dialogue.text = "每一个画面，都可以成为新的起点。";
    const chapter = { ...DEFAULT_EPISODE, episode: "1", title: "YOUR STORY" };
    const title = createEpisodeEntry(chapter);
    const project = { ...createProject(), title: "我的第一段故事", scenes: [title, scene, next],
      workspace: { draftScene: createScene(), episode: chapter, mode: "episode", activeSceneId: title.id } };
    await saveProjectWithAssets(project, [
      { id: "tutorial-background", kind: "background", name: "[原作] 背景 - street", mimeType: background.type, blob: background, createdAt: 0, source: { type: "original", group: "背景", assetId: "original:bgs/street.png" } },
      { id: "tutorial-sprite", kind: "sprite", name: "[原作] 玛丽娜 - muneutral", mimeType: sprite.type, blob: sprite, createdAt: 0, source: { type: "original", group: "玛丽娜", assetId: "original:sprites/marina/uniform/muneutral.png" } },
    ]);
  });
  await page.goto(baseURL);
  await page.locator(".save-indicator").filter({ hasText: "已自动保存" }).waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important;scroll-behavior:auto!important}input,textarea{caret-color:transparent!important}:focus{outline:none!important}" });
}

async function screenshot(page, device, id, focus, targets) {
  await page.evaluate(() => document.querySelectorAll("[data-tutorial-capture]").forEach((node) => node.remove()));
  await focus.scrollIntoViewIfNeeded();
  if (device === "desktop") await focus.evaluate((element) => {
    const pane = element.closest(".settings-pane");
    if (pane) {
      const header = pane.querySelector(".settings-pane-header");
      pane.scrollTop += element.getBoundingClientRect().top - pane.getBoundingClientRect().top - (header?.getBoundingClientRect().height ?? 0) - 16;
    }
  });
  if (device === "mobile" && !(await page.locator("dialog[open]").count())) {
    await focus.evaluate((element) => window.scrollTo(0, window.scrollY + element.getBoundingClientRect().top - 90));
  }
  await page.waitForLoadState("networkidle");
  const boxes = await Promise.all(targets.map((target) => target.boundingBox()));
  let desktopTop = Math.max(0, Math.min(320, Math.ceil(Math.max(...boxes.map((box) => box.y + box.height)) - 472)));
  if (desktopTop > 0 && desktopTop < 72) desktopTop = 72;
  const region = device === "mobile"
    ? { x: 0, y: Math.floor(Math.min(340, Math.max(72, (await focus.boundingBox()).y - 14))), width: 390, height: 480 }
    : { x: 0, y: desktopTop, width: 1280, height: 480 };
  for (const box of boxes) {
    if (!box || box.y < region.y || box.y + box.height > region.y + region.height) throw new Error(`${device}/${id}: annotation outside screenshot ${JSON.stringify({ boxes, region })}`);
  }
  await page.evaluate(({ boxes, region, cropped }) => {
    const root = document.querySelector("dialog[open]") ?? document.body;
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.dataset.tutorialCapture = "";
    svg.setAttribute("viewBox", `0 0 ${innerWidth} ${innerHeight}`);
    svg.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;pointer-events:none;overflow:visible";
    const make = (tag, attributes) => {
      const node = document.createElementNS(ns, tag);
      Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, String(value)));
      svg.append(node); return node;
    };
    boxes.forEach((box, index) => {
      make("rect", { x: box.x - 3, y: box.y - 3, width: box.width + 6, height: box.height + 6, rx: 3, fill: "#e8ce8d0b", stroke: "#f4d785", "stroke-width": 2 });
      const x = Math.max(region.x + 17, Math.min(region.x + region.width - 17, box.x - 12));
      const y = Math.max(region.y + 18, box.y - 10);
      make("circle", { cx: x, cy: y, r: 14, fill: "#e8ce8d", stroke: "#050505", "stroke-width": 3 });
      const text = make("text", { x, y: y + 5, "text-anchor": "middle", fill: "#080806", "font-family": "Arial,sans-serif", "font-size": 16, "font-weight": 700 });
      text.textContent = String(index + 1);
    });
    root.append(svg);
    if (cropped) {
      const frame = document.createElement("div");
      frame.id = "tutorial-capture-region";
      frame.dataset.tutorialCapture = "";
      frame.style.cssText = `position:fixed;left:${region.x}px;top:${region.y}px;width:${region.width}px;height:${region.height}px;pointer-events:none;z-index:2147483647`;
      root.append(frame);
    }
  }, { boxes, region, cropped: true });
  const path = new URL(`${device}/${id}.png`, destination).pathname;
  await page.locator("#tutorial-capture-region").screenshot({ path });
  await page.evaluate(() => document.querySelectorAll("[data-tutorial-capture]").forEach((node) => node.remove()));
  console.log(`Captured ${device}/${id}.png`);
}

try {
  for (const device of ["desktop", "mobile"]) {
    await mkdir(new URL(`${device}/`, destination), { recursive: true });
    const context = await browser.newContext({ viewport: device === "desktop" ? { width: 1280, height: 800 } : { width: 390, height: 900 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    await seed(page);
    const panel = async (name) => {
      if (device === "desktop" && name === "序列") return;
      await page.getByRole("navigation", { name: device === "mobile" ? "编辑面板" : "设置分区" }).getByRole("button", { name, exact: false }).click();
    };
    const title = page.locator('.settings-section:has(h2:text-is("章节"))');
    await screenshot(page, device, "title", title, [title]);
    await panel("样式");
    const type = page.locator(".settings-section.sliders");
    await screenshot(page, device, "type", type, [type.locator(".setting-slider").first().locator('input[type="range"]'), type.getByRole("button", { name: "重置字号", exact: true })]);
    await page.getByRole("button", { name: "场景编辑", exact: true }).click();
    await panel("素材");
    const background = page.locator('.component-section:has(h2:text-is("背景"))');
    await screenshot(page, device, "background", background, [background.locator(".line-button").first(), background.getByRole("searchbox")]);
    const sprites = page.locator('.component-section:has(h2:text-is("立绘"))');
    await screenshot(page, device, "sprites", sprites, [sprites.locator(".sprite-add-button"), sprites.locator(".sprite-layer-list")]);
    await panel("内容");
    const dialogue = page.locator('.component-section:has(h2:text-is("对话框"))');
    await screenshot(page, device, "dialogue", dialogue, [dialogue.locator("textarea")]);
    await panel("序列");
    const sequence = page.locator(".scene-timeline");
    await screenshot(page, device, "sequence", sequence, [sequence.locator("ol"), sequence.locator(".play-project")]);
    await page.getByRole("button", { name: "导出", exact: true }).click();
    const choices = page.locator(".export-options");
    await screenshot(page, device, "export", choices, [choices.getByRole("button", { name: "当前画面 PNG" }), choices.getByRole("button", { name: "导出工程" }), choices.getByRole("button", { name: "可播放 HTML" })]);
    await context.close();
  }
} finally { await browser.close(); }
