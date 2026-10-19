import { test, expect } from "@playwright/test";

for (const [width, height] of [[1440, 900], [834, 1194], [390, 844], [320, 700]]) {
  test(`sidebar navigation preserves content and asset choices at ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await expect(page.locator(".save-indicator")).toHaveText("已自动保存");
    await page.getByRole("button", { name: "场景编辑", exact: true }).click();
    const navigation = page.getByRole("navigation", { name: width < 760 ? "编辑面板" : "设置分区" });
    const choose = async (name) => navigation.getByRole("button", { name: new RegExp(`^${name}`) }).click();
    await page.getByLabel("对话文字", { exact: true }).fill("切换分区后，继续编辑同一份场景。");
    await choose("素材");
    await expect(page.getByLabel("对话文字", { exact: true })).toBeHidden();
    const background = page.getByRole("region", { name: "背景", exact: true });
    await background.getByRole("button", { name: /^本地素材/ }).click();
    await expect(background.getByText("还没有可复用的本地素材")).toBeVisible();
    await background.getByRole("button", { name: "原作素材", exact: true }).click();
    await background.getByRole("searchbox").fill("street");
    await background.locator('.original-shelf button[title="背景 / street"]').click();
    await expect(background.locator(".asset-file-preview img")).toBeVisible();
    await background.getByRole("switch", { name: "背景开关", exact: true }).click();
    await expect(background.getByRole("searchbox")).toBeHidden();
    await background.getByRole("switch", { name: "背景开关", exact: true }).click();
    await expect(background.getByRole("searchbox")).toHaveValue("street");
    await choose("样式");
    await expect(background).toBeHidden();
    const zoom = page.getByRole("spinbutton", { name: "缩放数值", exact: true });
    await zoom.fill("125");
    await choose("内容");
    await expect(page.getByLabel("对话文字", { exact: true })).toHaveValue("切换分区后，继续编辑同一份场景。");
    await choose("样式");
    await expect(zoom).toHaveValue("125");
    await choose("素材");
    await expect(background.getByRole("searchbox")).toHaveValue("street");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    // The same navigation state remains usable after rotating between layouts.
    await page.setViewportSize(width < 760 ? { width: 1024, height: 768 } : { width: 390, height: 844 });
    const rotatedNavigation = page.getByRole("navigation", { name: width < 760 ? "设置分区" : "编辑面板" });
    await rotatedNavigation.getByRole("button", { name: /^内容/ }).click();
    await expect(page.getByLabel("对话文字", { exact: true })).toHaveValue("切换分区后，继续编辑同一份场景。");
  });
}
