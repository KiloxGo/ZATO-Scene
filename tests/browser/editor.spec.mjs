import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

async function ready(page) {
  await page.goto("/");
  await expect(page.locator(".save-indicator")).toHaveText("已自动保存");
}

async function savedProject(page) {
  return page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("zato-story-studio", 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const result = await new Promise((resolve) => {
      const request = db.transaction("projects", "readonly").objectStore("projects").get("active-project");
      request.onsuccess = () => resolve(request.result);
    });
    db.close();
    return result;
  });
}

async function useScene(page) {
  await page.getByRole("button", { name: "场景编辑", exact: true }).click();
}

test("tutorial opens only on request and returns focus when closed", async ({ page }) => {
  await ready(page);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const help = page.getByRole("button", { name: "使用教程", exact: true });
  await help.click();
  const dialog = page.getByRole("dialog", { name: "使用教程" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "第7页：保存与导出", exact: true }).click();
  await expect(dialog.getByRole("heading", { name: "保存与导出", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(help).toBeFocused();
});

for (const [width, height] of [[1280, 900], [1024, 768], [390, 844], [320, 568], [844, 390]]) {
  test(`tutorial slides retain their dimensions at ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await ready(page);
    await page.getByRole("button", { name: "使用教程", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "使用教程" });
    const initial = await dialog.boundingBox();
    await expect(dialog.getByRole("button", { name: "上一页", exact: true })).toBeDisabled();
    for (let index = 0; index < 7; index += 1) {
      const image = dialog.locator(".tutorial-screenshot img");
      await expect.poll(() => image.evaluate((element) => element.complete && element.naturalWidth > 0)).toBe(true);
      const source = await image.evaluate((element) => element.currentSrc);
      expect(source).toContain(width < 760 ? "/tutorial/mobile/" : "/tutorial/desktop/");
      expect(await dialog.boundingBox()).toEqual(initial);
      const next = dialog.getByRole("button", { name: "下一页", exact: true });
      const nextBox = await next.boundingBox();
      expect(nextBox.y + nextBox.height).toBeLessThanOrEqual(height);
      if (index < 6) await next.click();
    }
    await expect(dialog.getByRole("button", { name: "下一页", exact: true })).toBeDisabled();
    await page.keyboard.press("ArrowLeft");
    await expect(dialog.getByRole("heading", { name: "把场景排成一段故事", exact: true })).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expect(dialog.getByRole("heading", { name: "保存与导出", exact: true })).toBeVisible();
  });
}

test("tutorial supports horizontal touch gestures without changing editor content", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ready(page);
  const before = await savedProject(page);
  await page.getByRole("button", { name: "使用教程", exact: true }).click();
  const deck = page.locator(".tutorial-deck");
  await deck.dispatchEvent("touchstart", { touches: [{ identifier: 1, clientX: 280, clientY: 200 }] });
  await deck.dispatchEvent("touchend", { changedTouches: [{ identifier: 1, clientX: 80, clientY: 205 }] });
  await expect(page.getByRole("heading", { name: "调整文字的印刷质感", exact: true })).toBeVisible();
  await deck.dispatchEvent("touchstart", { touches: [{ identifier: 1, clientX: 80, clientY: 200 }] });
  await deck.dispatchEvent("touchend", { changedTouches: [{ identifier: 1, clientX: 280, clientY: 205 }] });
  await expect(page.getByRole("heading", { name: "填写章节标题", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "关闭使用教程", exact: true }).click();
  expect((await savedProject(page)).workspace).toEqual(before.workspace);
});

test("draft and current workspace survive reload", async ({ page }) => {
  await ready(page);
  await useScene(page);
  await page.getByLabel("对话文字", { exact: true }).fill("刷新后继续编辑这份草稿。");
  await expect(page.locator(".save-indicator")).toHaveText("已自动保存");
  await page.reload();
  await expect(page.getByLabel("对话文字", { exact: true })).toHaveValue("刷新后继续编辑这份草稿。");
  const saved = await savedProject(page);
  expect(saved.scenes).toHaveLength(0);
  expect(saved.workspace.mode).toBe("dialogue");
});

test("title changes, deletion and restoration are single undo steps", async ({ page }) => {
  await ready(page);
  const title = page.getByLabel("标题", { exact: true });
  await page.getByRole("button", { name: "＋ 加入序列", exact: true }).click();
  await title.fill("NEW TITLE");
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(title).toHaveValue("MARINA");
  await page.getByRole("button", { name: "重做", exact: true }).click();
  await expect(title).toHaveValue("NEW TITLE");
  await page.getByRole("button", { name: "删除", exact: true }).click();
  await expect(page.locator(".scene-timeline li.timeline-empty")).toBeVisible();
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(page.locator(".scene-timeline li:not(.timeline-empty)")).toHaveCount(1);
  await expect(title).toHaveValue("NEW TITLE");
});

test("numeric controls accept values and reset to their defaults", async ({ page }) => {
  await ready(page);
  await page.getByRole("navigation", { name: "设置分区" }).getByRole("button", { name: "样式", exact: true }).click();
  await page.getByRole("spinbutton", { name: "字号数值", exact: true }).fill("180");
  await expect(page.getByRole("slider", { name: "字号", exact: true })).toHaveValue("180");
  await page.getByRole("button", { name: "重置字号", exact: true }).click();
  await expect(page.getByRole("spinbutton", { name: "字号数值", exact: true })).toHaveValue("230");
});

test("assigning a sprite asset is undone in one step", async ({ page }) => {
  await ready(page);
  await useScene(page);
  await page.getByRole("navigation", { name: "设置分区" }).getByRole("button", { name: "素材", exact: true }).click();
  await page.getByRole("switch", { name: "立绘开关", exact: true }).click();
  await page.getByRole("button", { name: "＋ 添加立绘" }).click();
  const library = page.locator(".original-library.kind-sprite, .original-library:has(.kind-sprite)");
  await library.locator(".original-shelf button").first().click();
  await expect(page.locator(".sprite-layer-copy small")).not.toHaveText("尚未选择素材");
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(page.locator(".sprite-layer-copy small")).toHaveText("尚未选择素材");
  await expect(page.locator(".sprite-layer")).toHaveCount(1);
});

test("a corrupt referenced asset never replaces the saved project with an empty one", async ({ page }) => {
  await ready(page);
  await page.evaluate(async () => {
    const { createScene, createProject } = await import("/src/model.ts");
    const { saveProjectWithAssets } = await import("/src/storage.ts");
    const scene = createScene();
    scene.background.assetId = "broken-asset";
    const project = { ...createProject(), title: "保留这个作品", scenes: [scene] };
    await saveProjectWithAssets(project, [{ id: "broken-asset", kind: "background", name: "broken.png", mimeType: "image/png", blob: new Blob(["broken"], { type: "image/png" }), createdAt: Date.now() }]);
  });
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("无法读取素材");
  await expect(page.locator(".save-indicator")).toHaveText("已自动保存");
  const saved = await savedProject(page);
  expect(saved.title).toBe("保留这个作品");
  expect(saved.scenes).toHaveLength(1);
  await expect(page.getByLabel("作品标题", { exact: true })).toHaveValue("保留这个作品");
});

test("failed storage initialization disables automatic saving", async ({ page }) => {
  await ready(page);
  await useScene(page);
  await page.getByLabel("作品标题", { exact: true }).fill("读取失败也要保留");
  await expect(page.locator(".save-indicator")).toHaveText("已自动保存");
  await page.addInitScript(() => {
    window.originalDatabaseOpen = indexedDB.open.bind(indexedDB);
    indexedDB.open = () => { throw new Error("simulated storage failure"); };
  });
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("自动保存已暂停");
  await expect(page.getByRole("button", { name: "＋ 加入序列", exact: true })).toBeDisabled();
  const title = await page.evaluate(async () => {
    const db = await new Promise((resolve) => { const r = window.originalDatabaseOpen("zato-story-studio", 1); r.onsuccess = () => resolve(r.result); });
    const project = await new Promise((resolve) => { const r = db.transaction("projects", "readonly").objectStore("projects").get("active-project"); r.onsuccess = () => resolve(r.result); });
    db.close(); return project.title;
  });
  expect(title).toBe("读取失败也要保留");
});

test("catalog supports search, more results, and reuses original assets", async ({ page }) => {
  await ready(page);
  await useScene(page);
  await page.getByRole("navigation", { name: "设置分区" }).getByRole("button", { name: "素材", exact: true }).click();
  const library = page.locator(".original-library").first();
  await expect(library.locator(".original-shelf button")).toHaveCount(24);
  await library.getByRole("button", { name: "加载更多" }).click();
  await expect(library.locator(".original-shelf button")).toHaveCount(48);
  await library.getByRole("searchbox").fill("street");
  const asset = library.locator('.original-shelf button[title="背景 / street"]');
  await asset.click();
  await expect(asset).toBeEnabled();
  await asset.click();
  await expect(asset).toBeEnabled();
  const count = await page.evaluate(async () => (await (await import("/src/storage.ts")).loadAssets()).length);
  expect(count).toBe(1);
});

test("project export includes a draft and can be imported again", async ({ page }) => {
  await ready(page);
  await useScene(page);
  await page.getByLabel("对话文字", { exact: true }).fill("工程里的草稿");
  await page.getByRole("button", { name: "导出", exact: true }).click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "导出工程", exact: false }).click();
  const download = await downloading;
  const source = await readFile(await download.path(), "utf8");
  const bundle = JSON.parse(source);
  expect(bundle.project.workspace.draftScene.dialogue.text).toBe("工程里的草稿");
  page.on("dialog", (dialog) => dialog.accept());
  await page.locator('input[type=file][accept=".json,.zato,application/json"]').setInputFiles({ name: "roundtrip.zato.json", mimeType: "application/json", buffer: Buffer.from(source) });
  await page.getByRole("button", { name: "关闭保存与导出", exact: true }).click();
  await expect(page.getByLabel("对话文字", { exact: true })).toHaveValue("工程里的草稿");
});

test("invalid imports are rejected before altering the saved project", async ({ page }) => {
  await ready(page);
  const result = await page.evaluate(async () => {
    const { parseProjectBundle } = await import("/src/projectBundle.ts");
    try { parseProjectBundle(JSON.stringify({ format: "zato-story-project", version: 1, project: { scenes: [{ dialogue: { text: 123 } }] }, assets: [] })); return false; }
    catch { return true; }
  });
  expect(result).toBe(true);
});

test("disabled dynamic backgrounds remain hidden in exported HTML", async ({ page }) => {
  await ready(page);
  const html = await page.evaluate(async () => {
    const { createScene, createProject } = await import("/src/model.ts");
    const { createStandaloneHtml } = await import("/src/standaloneExport.ts");
    const scene = createScene();
    scene.background.assetId = "gif"; scene.background.enabled = false;
    const blob = await (await fetch("data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7")).blob();
    return createStandaloneHtml({ ...createProject(), scenes: [scene] }, new Map(), [{ id: "gif", kind: "background", name: "background.gif", mimeType: "image/gif", blob, createdAt: Date.now() }]);
  });
  await page.setContent(html);
  await expect(page.locator("#mediaClip")).toBeHidden();
  await expect(page.locator("#stage")).toBeVisible();
});

test("example appends two entries and can be undone", async ({ page }) => {
  await ready(page);
  await page.getByRole("button", { name: "使用教程", exact: true }).click();
  await page.getByRole("button", { name: "第7页：保存与导出", exact: true }).click();
  await page.getByRole("button", { name: "添加示例作品" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".scene-timeline li:not(.timeline-empty)")).toHaveCount(2);
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(page.locator(".timeline-empty")).toBeVisible();
});

test("video backgrounds play only in the active workspace and player", async ({ page }) => {
  await ready(page);
  await useScene(page);
  await page.locator('input[type=file][accept*="video/mp4"]').setInputFiles(new URL("../fixtures/background.mp4", import.meta.url).pathname);
  const media = page.locator("video.runtime-media-element");
  await expect(media).toHaveCount(1);
  await expect.poll(() => media.evaluate((video) => !video.paused && video.readyState >= 2)).toBe(true);
  await page.getByRole("button", { name: "＋ 加入序列", exact: true }).click();
  await page.locator(".preview-actions").getByRole("button", { name: "播放作品" }).click();
  await expect(page.locator(".story-player")).toBeVisible();
  await expect.poll(() => media.evaluate((video) => !video.paused)).toBe(true);
  await page.getByRole("button", { name: "退出", exact: true }).click();
  await page.getByRole("button", { name: "章节标题", exact: true }).click();
  await expect.poll(() => media.evaluate((video) => video.paused)).toBe(true);
  await useScene(page);
  await expect.poll(() => media.evaluate((video) => !video.paused)).toBe(true);
  await page.getByRole("button", { name: "导出", exact: true }).click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("dialog").getByRole("button", { name: "可播放 HTML" }).click();
  const html = await readFile(await (await downloading).path(), "utf8");
  await page.setContent(html);
  await expect(page.locator("#mediaClip")).toBeVisible();
  await expect.poll(() => page.locator("#media").evaluate((video) => !video.paused)).toBe(true);
});

test("exports a PNG with the expected artwork dimensions", async ({ page }) => {
  await ready(page);
  await page.getByRole("button", { name: "导出", exact: true }).click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "当前画面 PNG" }).click();
  const png = await readFile(await (await downloading).path());
  expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  expect(png.readUInt32BE(16)).toBe(1280);
  expect(png.readUInt32BE(20)).toBe(720);
});

test("legacy scenes retain component flags and migrate ordered sprite layers", async ({ page }) => {
  await ready(page);
  const result = await page.evaluate(async () => {
    const { normalizeScene, cloneScene } = await import("/src/model.ts");
    const scene = normalizeScene({ sprite: { enabled: true, assetId: "legacy-sprite", position: "left" }, dialogue: { enabled: false } });
    const cloned = cloneScene(scene, 2);
    return { count: scene.sprites.items.length, asset: scene.sprites.items[0].assetId,
      enabled: scene.sprites.enabled, dialogue: scene.dialogue.enabled,
      distinct: cloned.sprites.items[0].id !== scene.sprites.items[0].id };
  });
  expect(result).toEqual({ count: 1, asset: "legacy-sprite", enabled: true, dialogue: false, distinct: true });
});

test("standalone HTML keeps user text out of executable script", async ({ page }) => {
  await ready(page);
  const html = await page.evaluate(async () => {
    const { createProject, createScene } = await import("/src/model.ts");
    const { createStandaloneHtml } = await import("/src/standaloneExport.ts");
    const project = { ...createProject(), title: "<!--<script></script><script>window.injected=true</script>", scenes: [createScene()] };
    return createStandaloneHtml(project, new Map());
  });
  await page.setContent(html);
  expect(await page.evaluate(() => window.injected)).toBeUndefined();
  await expect(page.locator("#stage")).toBeVisible();
  expect(await page.locator("#project-data").evaluate((element) => JSON.parse(element.textContent).title)).toContain("window.injected=true");
});

for (const [width, height] of [[1440, 900], [1024, 768], [834, 1194], [768, 1024], [640, 900], [390, 844], [320, 700]]) {
  test(`layout fits ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await ready(page);
    await useScene(page);
    if (width < 760) {
      for (const name of ["内容", "素材", "样式", "序列"]) {
        await page.getByRole("navigation", { name: "编辑面板" }).getByRole("button", { name, exact: false }).click();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      }
    }
    const overflow = await page.evaluate(() => {
      const layout = document.querySelector(".game-layout");
      return layout.scrollWidth > layout.clientWidth || [...document.querySelectorAll(".setting-slider")].some((element) => element.clientWidth && element.scrollWidth > element.clientWidth);
    });
    expect(overflow).toBe(false);
  });
}
