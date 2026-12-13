import { test, expect } from "@playwright/test";

for (const [width, height] of [[1440, 900], [834, 1194], [390, 844], [320, 700]]) {
  test(`moving between settings keeps words, places and values at ${width} × ${height}`, async ({ page }) => {
    const text = "换了几次设置，继续编辑同一幕。";
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await expect(page.locator(".save-indicator")).toHaveText("已自动保存");
    const line = page.getByLabel("第 1 句台词", { exact: true });
    const tray = page.getByRole("region", { name: "选中内容的设置" });
    const places = page.getByRole("group", { name: "选择背景" });
    const zoom = page.getByRole("spinbutton", { name: "缩放数值", exact: true });
    const act = (name) => tray.getByRole("button", { name, exact: true }).click();
    await line.fill(text);
    await tray.getByRole("button", { name: "全部背景" }).click();
    const library = page.getByRole("dialog", { name: "全部背景" });
    await library.getByRole("button", { name: /^本地素材/ }).click();
    await expect(library.getByText("还没有可复用的本地素材")).toBeVisible();
    await library.getByRole("button", { name: "原作素材", exact: true }).click();
    await library.getByRole("searchbox").fill("street");
    await library.locator('.original-shelf button[title="背景 / street"]').click();
    await expect(library).toHaveCount(0);
    await act("微调");
    await zoom.fill("125");
    await tray.getByRole("tab", { name: "这一幕" }).click();
    await act("台词框");
    await tray.getByRole("tab", { name: "这一幕" }).click();
    await act("背景：街道");
    await expect(places.getByRole("button", { name: "街道", pressed: true })).toBeVisible();
    await act("微调");
    await expect(zoom).toHaveValue("125");
    await expect(line).toHaveValue(text);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    // The same scene stays usable after rotating between layouts.
    await page.setViewportSize(width < 760 ? { width: 1024, height: 768 } : { width: 390, height: 844 });
    await expect(line).toBeVisible();
    await expect(line).toHaveValue(text);
    await expect(zoom).toHaveValue("125");
    await line.focus();
    await line.press("End");
    await page.keyboard.type("完");
    await expect(line).toHaveValue(`${text}完`);
  });
}

test("people make room, places stay put, and the margin shows who speaks", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.locator(".save-indicator")).toHaveText("已自动保存");
  const tray = page.getByRole("region", { name: "选中内容的设置" });
  const act = (name) => tray.getByRole("button", { name, exact: true }).click();
  const add = async (label) => { await page.keyboard.press("Escape"); await act("添加人物"); await page.getByRole("group", { name: "选择人物" }).getByRole("button", { name: label, exact: true }).click(); };
  const centre = async (name) => { const box = await page.getByRole("button", { name: `画面上的${name}`, exact: true }).boundingBox(); return box.x + box.width / 2; };

  const place = page.getByRole("group", { name: "选择背景" }).getByRole("button", { name: "电话", exact: true });
  await place.click();
  await expect(place).toHaveAttribute("aria-pressed", "true");
  await expect(place).toBeInViewport();

  await add("玛丽娜 · 大衣");
  await expect(page.getByRole("button", { name: "画面上的玛丽娜" })).toBeVisible();
  const alone = await centre("玛丽娜");
  await add("伊拉 · 外套");
  await expect(page.getByRole("button", { name: "画面上的伊拉" })).toBeVisible();
  expect(await centre("玛丽娜")).toBeLessThan(alone - 50);
  expect(await centre("伊拉")).toBeGreaterThan(alone + 50);

  await page.getByLabel("第 1 句台词").fill("开头。");
  await page.getByLabel("第 1 句台词").press("Enter");
  await page.getByLabel("第 2 句说话人").fill("伊拉");
  for (const name of ["玛丽娜", "伊拉"]) {
    await page.keyboard.press("Escape");
    await act(name);
    await act("离场");
  }
  await expect(page.getByRole("button", { name: "第 2 句，伊拉的表情" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tray.getByRole("button", { name: "伊拉", exact: true })).toContainText("不在场");

  // The controls of the last line are not cut off at the bottom of a long scene.
  await page.getByLabel("第 2 句台词").focus();
  for (let index = 0; index < 25; index += 1) await page.keyboard.press("Enter");
  await expect(page.locator(".script-line")).toHaveCount(27);
  await expect(page.locator(".script-line.is-active .script-tools")).toBeInViewport({ ratio: 1 });
});

test("Vadim has one name, and Asya's figure leads to her faces", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".save-indicator")).toHaveText("已自动保存");
  const tray = page.getByRole("region", { name: "选中内容的设置" });
  await page.keyboard.press("Escape");
  await tray.getByRole("button", { name: "添加人物" }).click();
  const people = page.getByRole("group", { name: "选择人物" });
  await expect(people.getByRole("button", { name: /^瓦季姆/ })).toHaveCount(2);
  await expect(people.getByRole("button", { name: /加林/ })).toHaveCount(0);
  await expect(page.locator('#script-names option[value="加林"]')).toHaveCount(0);
  await people.getByRole("button", { name: "阿莎雅", exact: true }).click();
  await tray.getByRole("button", { name: "去头像里选表情" }).click();
  const faces = page.getByRole("group", { name: "头像的表情" }).getByRole("button");
  await expect(faces).toHaveCount(35);
  await expect(faces.first()).toHaveAccessibleName("neutral");
  await faces.first().click();
  await expect(page.getByRole("button", { name: "画面上的头像" })).toBeVisible();
  await page.screenshot({ path: "test-results/asya.png" });
});

test("the name of the current line can be set from the tray", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".save-indicator")).toHaveText("已自动保存");
  const tray = page.getByRole("region", { name: "选中内容的设置" });
  await page.getByLabel("第 1 句台词").fill("第一句。");
  await page.getByLabel("第 1 句台词").press("Enter");
  await tray.getByRole("tab", { name: "名字" }).click();
  await page.getByRole("group", { name: "选择名字" }).getByRole("button", { name: "瓦季姆" }).click();
  await expect(page.getByLabel("第 2 句说话人")).toHaveValue("瓦季姆");
  await expect(page.getByLabel("第 1 句说话人")).toHaveValue("");
  await tray.getByLabel("名字", { exact: true }).last().fill("广播");
  await expect(page.getByLabel("第 2 句说话人")).toHaveValue("广播");
  await page.getByRole("group", { name: "选择名字" }).getByRole("button", { name: "独白" }).click();
  await expect(page.getByLabel("第 2 句说话人")).toHaveValue("");
});
