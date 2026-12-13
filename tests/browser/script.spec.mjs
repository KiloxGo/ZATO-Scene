import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

async function openScene(page) {
  await page.goto("/");
  await expect(page.locator(".save-indicator")).toHaveText("已自动保存");
}
const rows = (page) => page.locator(".script-line");
const texts = (page) => page.locator(".script-line textarea").evaluateAll((areas) => areas.map((area) => area.value));
const paste = (locator, text) => locator.evaluate((area, value) => {
  const clipboardData = new DataTransfer();
  clipboardData.setData("text/plain", value);
  area.focus();
  area.select();
  area.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
}, text);

test("lines are written, split, merged and undone like a script", async ({ page }) => {
  await openScene(page);
  const first = page.getByLabel("第 1 句台词", { exact: true });
  await page.getByLabel("第 1 句说话人").fill("玛丽娜");
  await first.fill("第一句。第二句。");
  await first.evaluate((area) => area.setSelectionRange(4, 4));
  await first.press("Enter");
  expect(await texts(page)).toEqual(["第一句。", "第二句。"]);
  const second = page.getByLabel("第 2 句台词");
  await expect(second).toBeFocused();
  await expect(page.getByLabel("第 2 句说话人")).toHaveValue("玛丽娜");
  await second.press("Backspace");
  expect(await texts(page)).toEqual(["第一句。第二句。"]);
  await expect(first).toBeFocused();
  // Each structural edit is its own undo step even though typing is grouped.
  const undo = page.getByRole("button", { name: "撤销", exact: true });
  await undo.click();
  expect(await texts(page)).toEqual(["第一句。", "第二句。"]);
  await undo.click();
  expect(await texts(page)).toEqual(["第一句。第二句。"]);
  await expect(page.getByLabel("第 1 句说话人")).toHaveValue("玛丽娜");
});

test("confirming a Chinese input candidate never splits a line", async ({ page }) => {
  await openScene(page);
  const first = page.getByLabel("第 1 句台词", { exact: true });
  await first.focus();
  await first.evaluate((area) => area.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true, cancelable: true })));
  await expect(rows(page)).toHaveCount(1);
});

test("a pasted script becomes lines with speakers and survives reload", async ({ page }) => {
  await openScene(page);
  await paste(page.getByLabel("第 1 句台词", { exact: true }), "雪还在下。\n\n玛丽娜：你在看什么？\n[阿莎雅] 没什么。\n我对自己说：别哭。");
  await expect(rows(page)).toHaveCount(4);
  const speakers = () => page.locator(".script-speaker").evaluateAll((inputs) => inputs.map((input) => input.value));
  expect(await speakers()).toEqual(["", "玛丽娜", "阿莎雅", ""]);
  expect(await texts(page)).toEqual(["雪还在下。", "你在看什么？", "没什么。", "我对自己说：别哭。"]);
  await page.getByRole("button", { name: "上移这一句" }).click();
  expect(await texts(page)).toEqual(["雪还在下。", "你在看什么？", "我对自己说：别哭。", "没什么。"]);
  await expect(page.locator(".save-indicator")).toHaveText("已自动保存");
  await page.reload();
  await expect(rows(page)).toHaveCount(4);
  expect(await speakers()).toEqual(["", "玛丽娜", "", "阿莎雅"]);
});

test("expressions carry forward and follow lines through reordering and copying", async ({ page }) => {
  await openScene(page);
  const result = await page.evaluate(async () => {
    const { cloneScene, createScene, createSpriteInstance } = await import("/src/model.ts");
    const { createLine, expandScenes, getLines, setLines } = await import("/src/script.ts");
    const { referencedAssetIds } = await import("/src/projectBundle.ts");
    const sprite = { ...createSpriteInstance(), assetId: "calm" };
    const base = { ...createScene(), sprites: { enabled: true, items: [sprite] } };
    const scene = setLines(base, [...getLines(base), createLine({ text: "b", looks: { [sprite.id]: "sad" } }), createLine({ text: "c" }), createLine({ text: "d", looks: { [sprite.id]: null } })]);
    const looks = (value) => expandScenes([value]).map((flat) => flat.sprites.items[0].assetId ?? null);
    const [a, b, ...rest] = getLines(scene);
    const swapped = setLines(scene, [b, a, ...rest]);
    return {
      original: looks(scene), swapped: looks(swapped), copied: looks(cloneScene(scene, 2)),
      removedFirst: looks(setLines(scene, getLines(scene).slice(2))),
      referenced: [...referencedAssetIds({ scenes: [scene] })],
      uniqueIds: new Set(getLines(swapped).map((line) => line.id)).size,
    };
  });
  expect(result).toEqual({
    original: ["calm", "sad", "sad", null], swapped: ["sad", "calm", "calm", null], copied: ["calm", "sad", "sad", null],
    removedFirst: ["calm", null], referenced: ["calm", "sad"], uniqueIds: 4,
  });
});

test("choosing an expression changes only the current line onward", async ({ page }) => {
  await openScene(page);
  const tray = page.getByRole("region", { name: "选中内容的设置" });
  await page.keyboard.press("Escape");
  await tray.getByRole("button", { name: "添加人物" }).click();
  await page.getByRole("group", { name: "选择人物" }).getByRole("button", { name: "玛丽娜 · 校服", exact: true }).click();
  const looks = page.getByRole("group", { name: "玛丽娜的表情" });
  const chosen = (name) => expect(looks.getByRole("button", { name, exact: true })).toHaveAttribute("aria-pressed", "true");
  await chosen("muneutral");
  await page.getByRole("button", { name: "＋ 下一句" }).click();
  await expect(tray).toContainText("从第 2 句起");
  await looks.getByRole("button", { name: "muangry", exact: true }).click();
  await chosen("muangry");
  await page.getByLabel("第 1 句台词", { exact: true }).focus();
  await chosen("muneutral");
  // The face in the margin marks the line where the look changes and leads back to it.
  await page.getByRole("button", { name: "第 2 句，玛丽娜的表情" }).click();
  await chosen("muangry");
  await looks.getByRole("button", { name: "沿用上一句" }).click();
  await chosen("muneutral");
  await expect(page.getByRole("button", { name: "第 2 句，玛丽娜的表情" })).toHaveCount(0);
});

test("playback steps through lines, pauses and continues automatically, live and offline", async ({ page, context }) => {
  await openScene(page);
  await paste(page.getByLabel("第 1 句台词", { exact: true }), "一。\n玛丽娜：二。\n三。");
  await page.getByLabel("第 2 句台词").focus();
  await page.getByRole("button", { name: "先沉默一下" }).click();
  await expect(page.getByLabel("停顿秒数")).toHaveValue("1");
  await page.getByRole("button", { name: "说完等点击" }).click();
  await expect(page.getByRole("button", { name: "说完自动接下一句" })).toBeVisible();
  await page.getByRole("button", { name: "导出", exact: true }).click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("dialog").getByRole("button", { name: "可播放 HTML" }).click();
  const html = await readFile(await (await downloading).path(), "utf8");
  await page.getByRole("button", { name: "关闭保存与导出" }).click();

  const walk = async (target, text, stage) => {
    await expect(text).toHaveText("一。");
    await stage.click();
    await target.waitForTimeout(400);
    await expect(text).toHaveText("");
    await expect(text).toHaveText("二。");
    await expect(text).toHaveText("三。", { timeout: 4000 });
  };
  await page.getByRole("button", { name: "播放作品" }).click();
  await walk(page, page.locator(".playback-text"), page.locator(".story-player canvas"));
  await page.getByRole("button", { name: "退出", exact: true }).click();

  const offline = await context.newPage();
  await offline.setContent(html);
  await walk(offline, offline.locator("#text"), offline.locator("#frame"));
  // Three lines share one picture; only the nameplate needs a second overlay.
  expect(await offline.locator("#project-data").evaluate((element) => {
    const data = JSON.parse(element.textContent);
    return { scenes: data.scenes.length, images: data.images.length };
  })).toEqual({ scenes: 3, images: 3 });

  await page.getByLabel("第 3 句台词").focus();
  await page.getByRole("button", { name: "从这句播放" }).click();
  await expect(page.locator(".playback-text")).toHaveText("三。");
});

test("typing in a long work is as quick as in a short one", async ({ page }) => {
  // Frame times differ widely between machines and engines, so compare, not time.
  const keystroke = async (sceneCount, lineCount) => {
    await page.goto("/original-assets/manifest.json");
    await page.evaluate(async ({ sceneCount, lineCount }) => {
      const { createProject, createScene } = await import("/src/model.ts");
      const { createLine, getLines, setLines } = await import("/src/script.ts");
      const { saveProject } = await import("/src/storage.ts");
      const scenes = Array.from({ length: sceneCount }, (_, index) => { const scene = createScene(index + 1); return setLines(scene, [...getLines(scene), ...Array.from({ length: lineCount - 1 }, (_, line) => createLine({ speaker: "玛丽娜", text: `第 ${line + 2} 句。` }))]); });
      await saveProject({ ...createProject(), scenes, workspace: { activeSceneId: scenes[sceneCount >> 1].id } });
    }, { sceneCount, lineCount });
    await page.goto("/");
    await expect(rows(page)).toHaveCount(sceneCount * lineCount);
    const area = page.locator(".script-scene.is-active textarea").first();
    await area.focus();
    return area.evaluate(async (element) => {
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
      const times = [];
      for (let index = 0; index < 20; index += 1) {
        const start = performance.now();
        set.call(element, `${element.value}字`);
        element.dispatchEvent(new Event("input", { bubbles: true }));
        await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
        times.push(performance.now() - start);
      }
      return times.sort((a, b) => a - b)[10];
    });
  };
  const short = await keystroke(1, 1);
  const long = await keystroke(60, 20);
  console.log(`median keystroke to paint: ${short.toFixed(1)} ms, with 1200 lines ${long.toFixed(1)} ms`);
  expect(long).toBeLessThan(short * 1.5 + 60);
});

test("double-clicking another line never hits the controls that move under the pointer", async ({ page }) => {
  await openScene(page);
  const first = page.getByLabel("第 1 句台词", { exact: true });
  await first.fill("第一句。");
  for (const text of ["第二句。", "第三句。"]) {
    await page.keyboard.press("Enter");
    await page.keyboard.type(text);
  }
  for (const [from, to] of [[1, 2], [1, 3], [2, 3], [3, 1]]) {
    await page.getByLabel(`第 ${from} 句台词`, { exact: true }).focus();
    const box = await page.getByLabel(`第 ${to} 句台词`, { exact: true }).boundingBox();
    for (const offset of [12, 40, 90]) {
      await page.getByLabel(`第 ${from} 句台词`, { exact: true }).focus();
      await page.mouse.dblclick(box.x + offset, box.y + box.height / 2, { delay: 40 });
      await expect(page.locator(".story-player")).toHaveCount(0);
      await expect(page.locator(".script-line")).toHaveCount(3);
      await expect(page.getByLabel("停顿秒数")).toHaveCount(0);
    }
  }
});
