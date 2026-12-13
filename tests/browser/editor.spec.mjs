import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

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

const script = (page) => page.getByRole("complementary", { name: "剧本" });
const tray = (page) => page.getByRole("region", { name: "选中内容的设置" });
const line = (page, number = 1) => page.getByLabel(`第 ${number} 句台词`, { exact: true });
const tab = (page, name) => tray(page).getByRole("tab", { name, exact: true }).click();
const done = (page) => tab(page, "这一幕");
/** Opens an older work, exactly as a previous version stored it. */
async function openStored(page, build) {
  await page.goto("/original-assets/manifest.json");
  await page.evaluate(build);
  await ready(page);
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
  await expect(page.getByRole("heading", { name: "点画面，换地方", exact: true })).toBeVisible();
  await deck.dispatchEvent("touchstart", { touches: [{ identifier: 1, clientX: 80, clientY: 200 }] });
  await deck.dispatchEvent("touchend", { changedTouches: [{ identifier: 1, clientX: 280, clientY: 205 }] });
  await expect(page.getByRole("heading", { name: "像写剧本一样写", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "关闭使用教程", exact: true }).click();
  expect((await savedProject(page)).workspace).toEqual(before.workspace);
});

test("writing and the current place survive reload", async ({ page }) => {
  await ready(page);
  await line(page).fill("刷新后继续写这一句。");
  await page.getByRole("button", { name: "＋ 下一幕" }).click();
  await script(page).getByRole("region", { name: "第 2 幕" }).getByRole("textbox", { name: "第 1 句台词" }).fill("第二幕。");
  await expect(page.locator(".save-indicator")).toHaveText("已自动保存");
  await page.reload();
  await expect(line(page).first()).toHaveValue("刷新后继续写这一句。");
  await expect(page.locator(".script-scene.is-active")).toHaveAttribute("aria-label", "第 2 幕");
  expect((await savedProject(page)).scenes).toHaveLength(2);
});

test("unfinished pages from older versions join the end of the script", async ({ page }) => {
  await openStored(page, async () => {
    const { createProject, createScene, DEFAULT_EPISODE } = await import("/src/model.ts");
    const { saveProject } = await import("/src/storage.ts");
    const written = { ...createScene(1), label: "写好的" };
    written.dialogue.text = "已经在序列里。"; written.dialogue.size = 31;
    const draft = createScene(2);
    draft.dialogue.text = "还没加入序列。";
    await saveProject({ ...createProject(), title: "旧作品", scenes: [written],
      workspace: { draftScene: draft, episode: { ...DEFAULT_EPISODE, title: "OLD TITLE" }, activeSceneId: draft.id, mode: "dialogue" } });
  });
  await expect(page.locator(".script-line textarea")).toHaveCount(2);
  await expect(page.getByLabel("标题", { exact: true })).toHaveValue("OLD TITLE");
  await expect(page.locator(".script-scene.is-active textarea")).toHaveValue("还没加入序列。");
  await page.getByLabel("作品标题").fill("旧作品，继续写");
  await expect(page.locator(".save-indicator")).toHaveText("已自动保存");
  // Saving in the new form and opening again must not add the drafts twice.
  await page.reload();
  await expect(page.getByLabel("作品标题")).toHaveValue("旧作品，继续写");
  await expect(page.locator(".script-line textarea")).toHaveCount(2);
  const saved = await savedProject(page);
  expect(saved.scenes.map((scene) => scene.entryType)).toEqual(["scene", "episode", "scene"]);
  expect(saved.scenes[0].dialogue.size).toBe(31);
});

test("an untouched older workspace adds nothing to the script", async ({ page }) => {
  await openStored(page, async () => {
    const { createProject, createScene, DEFAULT_EPISODE } = await import("/src/model.ts");
    const { saveProject } = await import("/src/storage.ts");
    const scene = createScene(1);
    scene.dialogue.text = "只有这一句。";
    await saveProject({ ...createProject(), scenes: [scene], workspace: { draftScene: createScene(1), episode: DEFAULT_EPISODE, activeSceneId: scene.id, mode: "episode" } });
  });
  await expect(page.locator(".script-line textarea")).toHaveCount(1);
  await expect(page.locator(".script-chapter")).toHaveCount(0);
});

test("title changes, deletion and restoration are single undo steps", async ({ page }) => {
  await ready(page);
  const title = page.getByLabel("标题", { exact: true });
  await page.getByRole("button", { name: "＋ 开头加章节标题" }).click();
  await expect(title).toBeFocused();
  await title.fill("NEW TITLE");
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(title).toHaveValue("");
  await page.getByRole("button", { name: "重做", exact: true }).click();
  await expect(title).toHaveValue("NEW TITLE");
  await tray(page).getByRole("button", { name: "删除", exact: true }).click();
  await expect(title).toHaveCount(0);
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(title).toHaveValue("NEW TITLE");
  // The last entry leaves an empty page behind, never an empty work.
  await tray(page).getByRole("button", { name: "删除", exact: true }).click();
  await expect(line(page)).toBeVisible();
});

test("scenes are added, carried over, reordered and copied", async ({ page }) => {
  await ready(page);
  await line(page).fill("一");
  for (const text of ["二", "三"]) {
    await page.getByRole("button", { name: "＋ 下一幕" }).click();
    await expect(page.locator(".script-scene.is-active textarea")).toBeFocused();
    await page.keyboard.type(text);
  }
  const texts = () => page.locator(".script-line textarea").evaluateAll((areas) => areas.map((area) => area.value).join(""));
  await done(page);
  await tray(page).getByRole("button", { name: "上移", exact: true }).click();
  expect(await texts()).toBe("一三二");
  await tray(page).getByRole("button", { name: "复制", exact: true }).click();
  expect(await texts()).toBe("一三三二");
  await page.getByRole("button", { name: "目录" }).click();
  const entries = page.locator(".script-outline li");
  await expect(entries).toHaveCount(4);
  await entries.nth(3).dragTo(entries.nth(0));
  await expect(entries.first()).toContainText("二");
  await entries.first().getByRole("button").click();
  expect(await texts()).toBe("二一三三");
  await expect(page.locator(".script-line textarea").first()).toBeFocused();
  // One history for the whole script, reachable while typing.
  await page.keyboard.press("Control+z");
  expect(await texts()).toBe("一三三二");
  // The arrows walk from the last line of one scene into the next.
  await page.locator(".script-line textarea").first().focus();
  await page.keyboard.press("End");
  await page.keyboard.press("ArrowDown");
  await expect(page.locator(".script-line textarea").nth(1)).toBeFocused();
});

test("numeric controls accept values and reset to their defaults", async ({ page }) => {
  await ready(page);
  await page.getByRole("button", { name: "＋ 开头加章节标题" }).click();
  await page.getByRole("spinbutton", { name: "字号数值", exact: true }).fill("180");
  await expect(page.getByRole("slider", { name: "字号", exact: true })).toHaveValue("180");
  await page.getByRole("button", { name: "重置字号", exact: true }).click();
  await expect(page.getByRole("spinbutton", { name: "字号数值", exact: true })).toHaveValue("230");
});

test("text settings apply to the whole work unless limited to one scene", async ({ page }) => {
  await ready(page);
  await line(page).fill("一");
  await page.getByRole("button", { name: "＋ 下一幕" }).click();
  await done(page);
  await tray(page).getByRole("button", { name: "台词框" }).click();
  const size = page.getByRole("spinbutton", { name: "字号数值", exact: true });
  await size.fill("30");
  const sizes = async () => {
    await expect(page.locator(".save-indicator")).toHaveText("已自动保存");
    return (await savedProject(page)).scenes.map((scene) => scene.dialogue.size);
  };
  await expect.poll(sizes).toEqual([30, 30]);
  await tray(page).getByRole("button", { name: "只改这一幕" }).click();
  await size.fill("36");
  await expect.poll(sizes).toEqual([30, 36]);
  await tray(page).getByRole("button", { name: "整部作品" }).click();
  await expect(tray(page)).toContainText("各幕现在不一样");
});

test("every part of a scene can be reached, changed and removed from the tray", async ({ page }) => {
  await ready(page);
  // Every kind of setting is in sight from the start, whatever is open.
  for (const name of ["这一幕", "背景", "人物", "头像", "名字", "日期", "飘雪", "台词框"]) await expect(tray(page).getByRole("tab", { name, exact: true })).toBeInViewport({ ratio: 1 });
  await tab(page, "飘雪");
  await tray(page).getByRole("button", { name: "下雪" }).click();
  await page.getByRole("spinbutton", { name: "密度数值" }).fill("70");
  await done(page);
  await tray(page).getByRole("button", { name: "飘雪" }).click();
  await expect(page.getByRole("spinbutton", { name: "密度数值" })).toHaveValue("70");
  await tray(page).getByRole("button", { name: "停雪" }).click();
  await page.getByRole("button", { name: "画面上的日期" }).click();
  await tray(page).getByLabel("文字", { exact: true }).fill("一月 一日");
  await tray(page).getByRole("button", { name: "不要日期" }).click();
  await expect(tray(page).getByRole("button", { name: "添加日期" })).toBeVisible();
  await tab(page, "头像");
  await page.getByRole("group", { name: "头像的表情" }).getByRole("button", { name: "calm", exact: true }).click();
  await expect(page.getByRole("button", { name: "画面上的头像" })).toBeVisible();
  await page.keyboard.press("Escape");
  await tray(page).getByRole("button", { name: "台词框" }).click();
  await tray(page).getByRole("button", { name: "这一幕不要台词框" }).click();
  await expect(page.getByText("只有画面，没有台词")).toBeVisible();
  await page.getByRole("button", { name: "写台词" }).click();
  await expect(line(page)).toBeFocused();
  await expect(page.locator(".save-indicator")).toHaveText("已自动保存");
  const [scene] = (await savedProject(page)).scenes;
  expect({ snow: scene.snow, date: scene.date, portrait: scene.portrait.enabled }).toMatchObject({ snow: { enabled: false, density: 70 }, date: { enabled: false, text: "一月 一日" }, portrait: true });
});

test("adding a person is undone in one step", async ({ page }) => {
  await ready(page);
  await done(page);
  await tray(page).getByRole("button", { name: "添加人物" }).click();
  await page.getByRole("group", { name: "选择人物" }).getByRole("button", { name: "玛丽娜 · 校服", exact: true }).click();
  await expect(page.getByRole("button", { name: "画面上的玛丽娜" })).toBeVisible();
  await expect(page.getByRole("group", { name: "玛丽娜的表情" }).getByRole("button", { pressed: true })).toHaveCount(1);
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(page.locator(".stage-sprite")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "撤销", exact: true })).toBeDisabled();
});

test("somebody can enter at a later line", async ({ page }) => {
  await ready(page);
  await line(page).fill("没有人。");
  await line(page).press("Enter");
  await done(page);
  await tray(page).getByRole("button", { name: "添加人物" }).click();
  await tray(page).getByRole("button", { name: "第 2 句入场" }).click();
  await page.getByRole("group", { name: "选择人物" }).getByRole("button", { name: "伊拉 · 校服", exact: true }).click();
  await expect(page.locator(".stage-sprite")).toHaveCount(1);
  await line(page, 1).focus();
  await expect(page.locator(".stage-sprite")).toHaveCount(0);
  await line(page, 2).focus();
  await tray(page).getByRole("button", { name: "离场" }).click();
  await expect(page.locator(".stage-sprite")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "第 2 句，伊拉的表情" })).toHaveText("离场");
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
  await page.getByLabel("作品标题", { exact: true }).fill("读取失败也要保留");
  await expect(page.locator(".save-indicator")).toHaveText("已自动保存");
  await page.addInitScript(() => {
    window.originalDatabaseOpen = indexedDB.open.bind(indexedDB);
    indexedDB.open = () => { throw new Error("simulated storage failure"); };
  });
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("自动保存已暂停");
  await expect(page.getByRole("button", { name: "播放作品", exact: true })).toBeDisabled();
  await expect(line(page)).toBeDisabled();
  const title = await page.evaluate(async () => {
    const db = await new Promise((resolve) => { const r = window.originalDatabaseOpen("zato-story-studio", 1); r.onsuccess = () => resolve(r.result); });
    const project = await new Promise((resolve) => { const r = db.transaction("projects", "readonly").objectStore("projects").get("active-project"); r.onsuccess = () => resolve(r.result); });
    db.close(); return project.title;
  });
  expect(title).toBe("读取失败也要保留");
});

test("catalog supports search, more results, and reuses original assets", async ({ page }) => {
  await ready(page);
  const open = () => tray(page).getByRole("button", { name: "全部背景" }).click();
  await open();
  const library = page.getByRole("dialog", { name: "全部背景" }).locator(".original-library");
  await expect(library.locator(".original-shelf button")).toHaveCount(24);
  await library.getByRole("button", { name: "加载更多" }).click();
  await expect(library.locator(".original-shelf button")).toHaveCount(48);
  for (let round = 0; round < 2; round += 1) {
    await library.getByRole("searchbox").fill("street");
    await library.locator('.original-shelf button[title="背景 / street"]').click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("group", { name: "选择背景" }).getByRole("button", { name: "街道", pressed: true })).toBeVisible();
    if (round === 0) await open();
  }
  const count = await page.evaluate(async () => (await (await import("/src/storage.ts")).loadAssets()).length);
  expect(count).toBe(1);
});

test("a project is exported and can be imported again", async ({ page }) => {
  await ready(page);
  await line(page).fill("工程里的台词");
  await page.getByRole("button", { name: "导出", exact: true }).click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "导出工程", exact: false }).click();
  const download = await downloading;
  const source = await readFile(await download.path(), "utf8");
  const bundle = JSON.parse(source);
  expect(bundle.project.scenes[0].dialogue.text).toBe("工程里的台词");
  page.on("dialog", (dialog) => dialog.accept());
  bundle.project.scenes[0].dialogue.text = "导入之后";
  await page.locator('input[type=file][accept=".json,.zato,application/json"]').setInputFiles({ name: "roundtrip.zato.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(bundle)) });
  await page.getByRole("button", { name: "关闭保存与导出", exact: true }).click();
  await expect(line(page)).toHaveValue("导入之后");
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

test("the example fills an empty work, follows a written one, and can be undone", async ({ page }) => {
  await ready(page);
  await page.getByRole("button", { name: "先看一个示例" }).click();
  await expect(page.locator(".script-chapter, .script-scene")).toHaveCount(2);
  await expect(page.locator(".script-line")).toHaveCount(3);
  await page.getByRole("button", { name: "使用教程", exact: true }).click();
  await page.getByRole("button", { name: "第7页：保存与导出", exact: true }).click();
  await page.getByRole("button", { name: "添加示例作品" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".script-chapter, .script-scene")).toHaveCount(4);
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(page.locator(".script-chapter, .script-scene")).toHaveCount(2);
});

test("video backgrounds play only in the active workspace and player", async ({ page }) => {
  await ready(page);
  await page.getByRole("button", { name: "＋ 开头加章节标题" }).click();
  await line(page).focus();
  await page.locator('input[type=file][accept*="video/mp4"]').setInputFiles(fileURLToPath(new URL("../fixtures/background.mp4", import.meta.url)));
  const media = page.locator("video.runtime-media-element");
  await expect(media).toHaveCount(1);
  await expect.poll(() => media.evaluate((video) => !video.paused && video.readyState >= 2)).toBe(true);
  await page.getByRole("button", { name: "从这句播放" }).click();
  await expect(page.locator(".story-player")).toBeVisible();
  await expect.poll(() => media.evaluate((video) => !video.paused)).toBe(true);
  await page.getByRole("button", { name: "退出", exact: true }).click();
  await page.getByLabel("标题", { exact: true }).focus();
  await expect.poll(() => media.evaluate((video) => video.paused)).toBe(true);
  await line(page).focus();
  await expect.poll(() => media.evaluate((video) => !video.paused)).toBe(true);
  await page.getByRole("button", { name: "导出", exact: true }).click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("dialog").getByRole("button", { name: "可播放 HTML" }).click();
  const html = await readFile(await (await downloading).path(), "utf8");
  await page.setContent(html);
  // The chapter title moves on by itself. Clicking could race past the only scene.
  await expect(page.locator("#mediaClip")).toBeVisible({ timeout: 15000 });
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
    await page.getByRole("button", { name: "先看一个示例" }).click();
    await expect(page.locator(".script-line")).toHaveCount(3);
    const fits = async () => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect(await page.locator(".tray").evaluate((element) => element.scrollWidth <= element.clientWidth + 1 && element.getBoundingClientRect().bottom <= innerHeight + 1)).toBe(true);
    };
    await fits();
    for (const name of ["台词框", "日期", "玛丽娜", "背景：街道"]) {
      await tray(page).getByRole("button", { name, exact: true }).click();
      await fits();
      const fine = tray(page).getByRole("button", { name: "微调" });
      if (await fine.count()) { await fine.click(); await fits(); }
      await done(page);
    }
    const overflow = await page.evaluate(() => {
      const layout = document.querySelector(".game-layout");
      return layout.scrollWidth > layout.clientWidth || [...document.querySelectorAll(".setting-slider")].some((element) => element.clientWidth && element.scrollWidth > element.clientWidth);
    });
    expect(overflow).toBe(false);
  });
}

test.describe("on a slow or failing connection", () => {
  const manifest = "**/original-assets/manifest.json";
  const example = (page) => page.getByRole("button", { name: "先看一个示例" });

  test("the example waits for its pictures and keeps what was written meanwhile", async ({ page }) => {
    await page.route(manifest, async (route) => { await new Promise((resolve) => setTimeout(resolve, 2500)); await route.continue(); });
    await ready(page);
    await example(page).click();
    await expect(page.getByText("正在载入示例……")).toBeVisible();
    await line(page).fill("等待时写的一句。");
    await expect(page.locator(".script-scene")).toHaveCount(2);
    await expect(line(page).first()).toHaveValue("等待时写的一句。");
    await expect(page.getByRole("button", { name: "画面上的玛丽娜" })).toBeVisible();
    await expect(page.getByText("正在载入示例……")).toHaveCount(0);
    await expect(page.locator(".save-indicator")).toHaveText("已自动保存");
    expect((await savedProject(page)).scenes.at(-1).background.assetId).toBeTruthy();
  });

  test("a failed example says so and can be tried again", async ({ page }) => {
    await page.route("**/original-assets/bgs/street.png", (route) => route.abort());
    await ready(page);
    await example(page).click();
    await expect(page.getByText("示例载入失败，请检查网络后重试。")).toBeVisible();
    await expect(page.locator(".script-chapter")).toHaveCount(0);
    await page.unroute("**/original-assets/bgs/street.png");
    await example(page).click();
    await expect(page.locator(".script-line")).toHaveCount(3);
    await expect(page.getByRole("button", { name: "画面上的玛丽娜" })).toBeVisible();
  });

  test("the places appear after the catalogue failed once", async ({ page }) => {
    let failed = false;
    await page.route(manifest, (route) => { if (failed) return route.continue(); failed = true; return route.abort(); });
    await ready(page);
    await expect(page.getByRole("group", { name: "选择背景" }).getByRole("button", { name: "街道", exact: true })).toBeVisible();
  });
});
