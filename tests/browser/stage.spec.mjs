import { test, expect } from "@playwright/test";

/** Two overlapping figures: solid columns inside wide transparent margins. */
async function openStage(page, overrides = {}) {
  await page.goto("/original-assets/manifest.json");
  await page.evaluate(async (overrides) => {
    const { createProject, createScene, createSpriteInstance } = await import("/src/model.ts");
    const { saveProjectWithAssets } = await import("/src/storage.ts");
    const figure = async (color) => {
      const canvas = document.createElement("canvas");
      canvas.width = 450; canvas.height = 720;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = color; ctx.fillRect(150, 120, 150, 600);
      return new Promise((resolve) => canvas.toBlob(resolve));
    };
    const back = { ...createSpriteInstance(), label: "后排", assetId: "back", position: "left" };
    const front = { ...createSpriteInstance(), label: "前排", assetId: "front", position: "center" };
    const scene = { ...createScene(), sprites: { enabled: true, items: [back, front] }, ...overrides };
    await saveProjectWithAssets({ ...createProject(), scenes: [scene], workspace: { activeSceneId: scene.id } },
      await Promise.all([["back", "#f00"], ["front", "#0f0"]].map(async ([id, color]) => ({ id, kind: "sprite", name: id, mimeType: "image/png", blob: await figure(color), createdAt: 0 }))));
  }, overrides);
  await page.goto("/");
  await expect(page.locator(".stage-sprite")).toHaveCount(2);
  await expect(page.locator(".save-indicator")).toHaveText("已自动保存");
}
const at = async (page, x, y) => {
  const box = await page.locator(".canvas-frame").boundingBox();
  return [box.x + x / 1280 * box.width, box.y + y / 720 * box.height];
};
const dragTo = async (page, from, to, options) => {
  await page.mouse.move(...await at(page, ...from));
  await page.mouse.down();
  await page.mouse.move(...await at(page, ...to), { steps: 6 });
  if (!options?.hold) await page.mouse.up();
};
const placed = async (page, index) => {
  await expect(page.locator(".save-indicator")).toHaveText("已自动保存");
  return page.evaluate(async (index) => {
    const { loadProject } = await import("/src/storage.ts");
    const { position, offsetX, offsetY, scale } = (await loadProject()).scenes[0].sprites.items[index];
    return { position, offsetX, offsetY, scale };
  }, index);
};
const undo = (page) => page.getByRole("button", { name: "撤销", exact: true });

test("a figure is dragged on the picture, saved, and undone in one step", async ({ page }) => {
  await openStage(page);
  await dragTo(page, [640, 300], [840, 260]);
  await expect.poll(() => placed(page, 1)).toMatchObject({ position: "right" , scale: 100 });
  const moved = await placed(page, 1);
  expect(Math.abs(moved.offsetX - (200 - 1280 * 0.16)) <= 3 || moved.offsetX === 0).toBe(true);
  expect(Math.abs(moved.offsetY + 40)).toBeLessThanOrEqual(3);
  expect(await placed(page, 0)).toMatchObject({ position: "left", offsetX: 0, offsetY: 0 });
  await undo(page).click();
  await expect.poll(() => placed(page, 1)).toEqual({ position: "center", offsetX: 0, offsetY: 0, scale: 100 });
  await expect(undo(page)).toBeDisabled();
});

test("dragging snaps to the original positions and shows a guide", async ({ page }) => {
  await openStage(page);
  await dragTo(page, [640, 300], [640 + 1280 * 0.16 + 6, 306], { hold: true });
  await expect(page.locator(".stage-guide")).toBeVisible();
  await page.mouse.up();
  await expect(page.locator(".stage-guide")).toHaveCount(0);
  await expect.poll(() => placed(page, 1)).toEqual({ position: "right", offsetX: 0, offsetY: 0, scale: 100 });
});

test("the frontmost visible figure is picked, not an empty margin", async ({ page }) => {
  await openStage(page);
  // The figures are narrow columns; x 435 belongs only to the back one.
  await dragTo(page, [435, 300], [335, 300]);
  await expect.poll(async () => (await placed(page, 0)).offsetX).toBeLessThan(-90);
  expect(await placed(page, 1)).toMatchObject({ position: "center", offsetX: 0 });
});

test("the corner handle scales from the feet and keys nudge", async ({ page }) => {
  await openStage(page);
  const figure = page.getByRole("button", { name: "画面上的前排" });
  await figure.focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => placed(page, 1)).toMatchObject({ position: "center", offsetX: 4, offsetY: 0 });
  await page.keyboard.press("Shift+ArrowUp");
  await expect.poll(() => placed(page, 1)).toMatchObject({ offsetX: 4, offsetY: -20 });
  await undo(page).click();
  await undo(page).click();
  await page.locator(".stage-sprite").last().focus();
  await dragTo(page, [715, 120], [715, 240]);
  // The figure is 600 px tall at 100%; its head drops by a fifth.
  await expect.poll(async () => Math.abs((await placed(page, 1)).scale - 80)).toBeLessThanOrEqual(2);
  expect(await placed(page, 1)).toMatchObject({ offsetX: 0, offsetY: 0 });
});

test("clicking the picture opens the matching control without moving anything", async ({ page }) => {
  await openStage(page);
  await page.mouse.click(...await at(page, 640, 300));
  await expect(page.getByRole("group", { name: "前排的表情" })).toBeVisible();
  await page.mouse.click(...await at(page, 435, 300));
  await expect(page.getByRole("group", { name: "后排的表情" })).toBeVisible();
  await expect(undo(page)).toBeDisabled();
  // The dialogue box covers the figures' legs and belongs to the line.
  await page.mouse.click(...await at(page, 640, 640));
  await expect(page.getByLabel("第 1 句台词", { exact: true })).toBeFocused();
  await expect(page.getByRole("spinbutton", { name: "字号数值" })).toBeVisible();
  await page.getByRole("button", { name: "画面上的背景" }).click({ position: { x: 8, y: 8 } });
  await expect(page.getByRole("group", { name: "选择背景" })).toBeVisible();
  await page.mouse.click(...await at(page, 1200, 30));
  await expect(page.getByRole("group", { name: "这一幕里有" })).toBeVisible();
  await expect(undo(page)).toBeDisabled();
});

for (const [width, height, share] of [[1440, 900, 0.64], [1920, 1080, 0.66], [1280, 720, 0.6], [1024, 768, 0.6]]) {
  test(`the stage is the largest thing at ${width} × ${height} and nothing scrolls away`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openStage(page);
    const frame = await page.locator(".canvas-frame").boundingBox();
    expect(frame.width / width).toBeGreaterThan(share);
    expect(frame.width / frame.height).toBeCloseTo(16 / 9, 1);
    expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight)).toBe(true);
    await expect(page.locator(".tray")).toBeInViewport({ ratio: 1 });
  });
}

test("on a phone the picture stays in view while writing further down", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openStage(page);
  const add = page.getByRole("button", { name: "＋ 下一句" });
  for (let index = 0; index < 10; index += 1) await add.click();
  await expect(page.getByLabel("第 11 句台词")).toBeFocused();
  const frame = await page.locator(".canvas-frame").boundingBox();
  expect(frame).toMatchObject({ x: 0, y: 0, width: await page.evaluate(() => document.documentElement.clientWidth) });
  expect((await page.getByLabel("第 11 句台词").boundingBox()).y).toBeGreaterThan(frame.height);
  const line = await page.getByLabel("第 11 句台词").boundingBox();
  expect(line.y + line.height).toBeLessThanOrEqual((await page.locator(".tray").boundingBox()).y);
});

test("somebody behind the dialogue box does not show again beside it", async ({ page }) => {
  await page.goto("/original-assets/manifest.json");
  const lit = await page.evaluate(async () => {
    const { createScene, createSpriteInstance } = await import("/src/model.ts");
    const { renderScene } = await import("/src/renderer.ts");
    const source = document.createElement("canvas");
    [source.width, source.height] = [400, 720];
    const paint = source.getContext("2d");
    paint.fillStyle = "#f00";
    paint.fillRect(0, 0, 400, 720);
    const image = new Image();
    image.src = source.toDataURL();
    await image.decode();
    const beside = (centerX, change = {}) => {
      const scene = createScene();
      scene.sprites = { enabled: true, items: [{ ...createSpriteInstance(1, "right"), offsetX: centerX - 1280 * 0.66, assetId: "figure" }] };
      scene.background.layout = change.layout ?? "framed";
      scene.dialogue.enabled = change.box ?? true;
      const canvas = document.createElement("canvas");
      [canvas.width, canvas.height] = [1280, 720];
      renderScene(canvas, scene, new Map([["figure", image]]));
      return [400, 650].map((y) => canvas.getContext("2d").getImageData(1160, y, 1, 1).data[0] > 200);
    };
    return { behind: beside(1050), outside: beside(1200), fullscreen: beside(1050, { layout: "fullscreen" }), noBox: beside(1050, { box: false }) };
  });
  expect(lit).toEqual({ behind: [true, false], outside: [true, true], fullscreen: [true, true], noBox: [true, true] });
});
