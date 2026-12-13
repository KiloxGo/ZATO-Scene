import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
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
    const angry = await (await fetch("/original-assets/sprites/marina/uniform/muangry.png")).blob();
    const sprite = await (await fetch("/original-assets/sprites/marina/uniform/muneutral.png")).blob();
    const scene = createScene(2);
    scene.label = "街道上的对话";
    scene.background.assetId = "tutorial-background";
    scene.sprites = { enabled: true, items: [{ ...createSpriteInstance(), assetId: "tutorial-sprite", label: "玛丽娜" }] };
    scene.nameplate = { enabled: true, text: "玛丽娜" };
    scene.dialogue.text = "从这里开始，写下属于你的故事。";
    scene.dialogue.text = "雪落得很慢，街灯一盏一盏亮起来。";
    scene.nameplate = { enabled: false, text: "" };
    const { createLine, getLines, setLines } = await import("/src/script.ts");
    const [marina] = scene.sprites.items;
    marina.position = "left";
    const written = setLines(scene, [...getLines(scene), createLine({ speaker: "玛丽娜", text: "你又在发呆。" }),
      createLine({ speaker: "玛丽娜", text: "我说，你到底有没有在听？", looks: { [marina.id]: "tutorial-angry" } })]);
    const next = cloneScene(scene, 3);
    next.label = "场景 3";
    next.dialogue.text = "她没有等我回答。";
    const chapter = { ...DEFAULT_EPISODE, episode: "1", title: "YOUR STORY" };
    const title = createEpisodeEntry(chapter);
    const project = { ...createProject(), title: "雪停之前", scenes: [title, written, next], workspace: { activeSceneId: written.id } };
    await saveProjectWithAssets(project, [
      { id: "tutorial-background", kind: "background", name: "[原作] 背景 - street", mimeType: background.type, blob: background, createdAt: 0, source: { type: "original", group: "背景", assetId: "original:bgs/street.png" } },
      { id: "tutorial-sprite", kind: "sprite", name: "[原作] 玛丽娜 - muneutral", mimeType: sprite.type, blob: sprite, createdAt: 0, source: { type: "original", group: "玛丽娜 · uniform", assetId: "original:sprites/marina/uniform/muneutral.png" } },
      { id: "tutorial-angry", kind: "sprite", name: "[原作] 玛丽娜 - muangry", mimeType: angry.type, blob: angry, createdAt: 0, source: { type: "original", group: "玛丽娜 · uniform", assetId: "original:sprites/marina/uniform/muangry.png" } },
    ]);
  });
  await page.goto(baseURL);
  await page.locator(".save-indicator").filter({ hasText: "已自动保存" }).waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important;scroll-behavior:auto!important}input,textarea{caret-color:transparent!important}:focus{outline:none!important}" });
}

async function screenshot(page, device, id, targets) {
  await page.evaluate(() => document.querySelectorAll("[data-tutorial-capture]").forEach((node) => node.remove()));
  await page.waitForLoadState("networkidle");
  const boxes = await Promise.all(targets.map((target) => target.boundingBox()));
  // The shortest scroll that still shows every annotated control.
  const { width, height } = page.viewportSize();
  const bottom = Math.ceil(Math.max(...boxes.map((box) => box.y + box.height))) + 8;
  const region = { x: 0, y: Math.max(0, Math.min(height - 480, bottom - 480)), width, height: 480 };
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
  const path = fileURLToPath(new URL(`${device}/${id}.png`, destination));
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
    const tray = page.locator(".tray");
    const strip = tray.locator(".tray-strip");
    const actions = tray.locator(".tray-actions");
    const script = page.locator(".script-scene").first();
    await page.getByLabel("第 2 句台词").first().focus();
    if (device === "mobile") await page.evaluate(() => window.scrollTo(0, document.querySelector(".script-lines").getBoundingClientRect().top + scrollY - 280));
    await screenshot(page, device, "dialogue", [script.locator(".script-line").first(), script.locator(".script-tools")]);
    await page.getByRole("button", { name: "画面上的背景" }).click({ position: { x: 5, y: 5 } });
    await screenshot(page, device, "background", [strip, actions]);
    await page.locator(".stage-sprite").focus();
    await screenshot(page, device, "sprites", [strip, actions]);
    await page.keyboard.press("Escape");
    await strip.getByRole("button", { name: "添加人物" }).evaluate((card) => card.scrollIntoView({ inline: "end" }));
    await screenshot(page, device, "type", [strip.getByRole("button", { name: "台词框" }), strip.getByRole("button", { name: "添加人物" })]);
    await page.getByLabel("标题", { exact: true }).focus();
    if (device === "mobile") await page.evaluate(() => window.scrollTo(0, 0));
    await screenshot(page, device, "title", [page.locator(".script-chapter")]);
    await page.getByRole("button", { name: "目录" }).click();
    if (device === "mobile") await page.evaluate(() => window.scrollTo(0, 0));
    await screenshot(page, device, "sequence", [device === "mobile" ? page.locator(".script-outline li").first() : page.locator(".script-outline"), page.getByRole("button", { name: "播放作品" })]);
    await page.locator(".script-outline button").nth(1).click();
    await page.getByRole("button", { name: "导出", exact: true }).click();
    const choices = page.locator(".export-options");
    await screenshot(page, device, "export", ["视频 MP4", "可播放 HTML", "导出工程"].map((name) => choices.getByRole("button", { name })));
    await context.close();
  }
} finally { await browser.close(); }
