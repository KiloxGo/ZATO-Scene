import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

const dialogue = "离得越远，那些微小的波动就越显得微不足道。一旦升得足够高，你的肉眼便再也无法分辨它们。\n这是网页原生文字。<b>依然显示为文字</b> 🌙";

async function seed(page) {
  await page.goto("/");
  await expect(page.locator(".save-indicator")).toHaveText("已自动保存");
  await page.evaluate(async (dialogue) => {
    const { createProject, createScene, createSpriteInstance, createEpisodeEntry, DEFAULT_EPISODE } = await import("/src/model.ts");
    const { saveProjectWithAssets } = await import("/src/storage.ts");
    const { cropOriginalBackgroundFrame } = await import("/src/assetPreparation.ts");
    const background = await cropOriginalBackgroundFrame(await (await fetch("/original-assets/bgs/street.png")).blob());
    const sprite = await (await fetch("/original-assets/sprites/marina/uniform/muneutral.png")).blob();
    const scene = createScene();
    scene.background.assetId = "playback-background";
    scene.sprites = { enabled: true, items: [{ ...createSpriteInstance(), assetId: "playback-sprite" }] };
    scene.nameplate = { enabled: true, text: "玛丽娜" };
    scene.dialogue.text = dialogue;
    scene.dialogue.charactersPerSecond = 1;
    const silent = createScene(2);
    silent.dialogue.enabled = false;
    const chapter = createEpisodeEntry(DEFAULT_EPISODE, 3);
    await saveProjectWithAssets({ ...createProject(), scenes: [scene, silent, chapter],
      workspace: { draftScene: createScene(), episode: DEFAULT_EPISODE, mode: "dialogue", activeSceneId: scene.id } }, [
      { id: "playback-background", kind: "background", name: "背景", mimeType: background.type, blob: background, createdAt: 0 },
      { id: "playback-sprite", kind: "sprite", name: "立绘", mimeType: sprite.type, blob: sprite, createdAt: 0 },
    ]);
  }, dialogue);
  await page.reload();
  await expect(page.locator(".save-indicator")).toHaveText("已自动保存");
  await page.evaluate(() => document.fonts.ready);
}

async function textMetrics(page) {
  return page.locator(".playback-text").evaluate((element) => {
    const style = getComputedStyle(element);
    const bounds = element.getBoundingClientRect();
    const stage = element.closest(".playback-stage").getBoundingClientRect();
    return {
      font: style.fontFamily, size: style.fontSize, weight: style.fontWeight, smoothing: style.webkitFontSmoothing,
      lineHeight: style.lineHeight, whiteSpace: style.whiteSpace, wrap: style.overflowWrap, color: style.color,
      x: bounds.x - stage.x, y: bounds.y - stage.y, width: bounds.width, height: bounds.height,
    };
  });
}

for (const [width, height] of [[1440, 900], [1024, 768], [390, 844]]) {
  test(`live and offline playback use identical native text at ${width} × ${height}`, async ({ page, context }, testInfo) => {
    await page.setViewportSize({ width, height });
    await seed(page);
    // Export through the real UI, then open the result with all network access blocked.
    await page.getByRole("button", { name: "导出", exact: true }).click();
    const downloading = page.waitForEvent("download");
    await page.getByRole("dialog").getByRole("button", { name: "可播放 HTML" }).click();
    const html = await readFile(await (await downloading).path(), "utf8");
    await page.getByRole("button", { name: "关闭保存与导出" }).click();
    await page.locator(".preview-actions").getByRole("button", { name: "播放作品" }).click();
    await expect(page.locator(".player-loading")).toHaveCount(0);
    const text = page.locator(".playback-text");
    await expect.poll(() => text.textContent()).not.toBe("");
    expect((await text.textContent()).length).toBeLessThan(dialogue.length);
    await page.locator(".story-player canvas").click();
    await expect(text).toHaveText(dialogue);
    await expect(text.locator("b")).toHaveCount(0);
    const liveMetrics = await textMetrics(page);
    const liveScreenshot = await text.screenshot();
    await expect(page.locator(".story-player canvas")).toHaveAttribute("width", "2560");

    const offline = await context.newPage();
    await offline.setViewportSize({ width, height });
    await offline.route("**/*", (route) => route.abort());
    const errors = [];
    offline.on("pageerror", (error) => errors.push(error.message));
    await offline.setContent(html);
    await expect(offline.locator("#status")).toHaveText("");
    await expect.poll(() => offline.locator("#text").textContent()).not.toBe("");
    await offline.locator("#frame").click();
    await expect(offline.locator("#text")).toHaveText(dialogue);
    expect(await textMetrics(offline)).toEqual(liveMetrics);
    const offlineScreenshot = await offline.locator("#text").screenshot();
    if (!liveScreenshot.equals(offlineScreenshot)) {
      await testInfo.attach("live-text", { body: liveScreenshot, contentType: "image/png" });
      await testInfo.attach("offline-text", { body: offlineScreenshot, contentType: "image/png" });
    }
    expect(liveScreenshot.equals(offlineScreenshot)).toBe(true);
    const frames = await offline.locator("#project-data").evaluate(async (element) => {
      const data = JSON.parse(element.textContent);
      return Promise.all(data.scenes.map(async ({ frame }) => {
        const image = new Image(); image.src = frame; await image.decode();
        return { png: frame.startsWith("data:image/png;"), width: image.naturalWidth, height: image.naturalHeight };
      }));
    });
    expect(frames).toEqual(Array(3).fill({ png: true, width: 2560, height: 1440 }));

    // Native text scales with the fitted stage when the device rotates/resizes.
    const resized = { width: height, height: width };
    await page.setViewportSize(resized);
    await offline.setViewportSize(resized);
    expect(await textMetrics(offline)).toEqual(await textMetrics(page));
    await page.keyboard.press("Space");
    await offline.keyboard.press("Space");
    await expect(page.locator(".playback-text")).toBeHidden();
    await expect(offline.locator("#text")).toBeHidden();
    await offline.keyboard.press("Space");
    await expect(offline.locator("#status")).toHaveText("");
    await expect(offline.locator("#text")).toBeHidden();
    await offline.keyboard.press("Space");
    await expect(offline.locator("#end")).toBeVisible();
    await offline.getByRole("button", { name: "重新播放" }).click();
    await expect(offline.locator("#end")).toBeHidden();
    await expect(offline.locator("#text")).toBeVisible();
    expect(errors).toEqual([]);
    await offline.close();
  });
}
