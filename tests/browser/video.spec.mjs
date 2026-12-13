import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

// WebKit builds for Linux have no video encoder; the fallback is tested separately.
const needsEncoder = () => test.skip(({ browserName }) => browserName === "webkit", "no encoder in this build");

async function openWork(page, { background, scenes } = {}) {
  const media = background ? [...await readFile(new URL(`../fixtures/${background}`, import.meta.url))] : undefined;
  await page.goto("/original-assets/manifest.json");
  await page.evaluate(async ({ media, background, scenes }) => {
    const { createEpisodeEntry, createProject, createScene, DEFAULT_EPISODE } = await import("/src/model.ts");
    const { createLine, getLines, setLines } = await import("/src/script.ts");
    const { saveProjectWithAssets } = await import("/src/storage.ts");
    const scene = createScene();
    scene.background.layout = "fullscreen";
    scene.background.assetId = media ? "media" : undefined;
    scene.dialogue.charactersPerSecond = 20;
    const written = setLines(scene, [{ ...getLines(scene)[0], text: "一二三四", auto: true }, createLine({ text: "五六", pause: 0.5, auto: true })]);
    const all = { title: createEpisodeEntry(DEFAULT_EPISODE), scene: written };
    const type = background?.endsWith("gif") ? "image/gif" : "video/mp4";
    await saveProjectWithAssets({ ...createProject(), title: "第一集/试播", scenes: scenes.map((name) => all[name]),
      workspace: { draftScene: createScene(), episode: DEFAULT_EPISODE, mode: "dialogue", activeSceneId: written.id } },
    media ? [{ id: "media", kind: "background", name: background, mimeType: type, blob: new Blob([new Uint8Array(media)], { type }), createdAt: 0 }] : []);
  }, { media, background, scenes });
  await page.goto("/");
  await expect(page.locator(".save-indicator")).toHaveText("已自动保存");
  await page.getByRole("button", { name: "导出", exact: true }).click();
  await page.getByRole("button", { name: "视频 MP4" }).click();
}

async function exportWork(page) {
  const downloading = page.waitForEvent("download", { timeout: 60000 });
  await page.getByRole("button", { name: "开始导出" }).click();
  const download = await downloading;
  return { name: download.suggestedFilename(), bytes: await readFile(await download.path()) };
}

/** Plays the result back and reads the average colour of an area at given times. */
const sample = (page, times, [x, y, width, height]) => page.getByLabel("导出的视频").evaluate(async (video, { times, area }) => {
  if (video.readyState < 1) await new Promise((resolve) => video.addEventListener("loadedmetadata", resolve, { once: true }));
  const canvas = document.createElement("canvas");
  const scale = video.videoWidth / 1280;
  const source = area.map((value) => Math.round(value * scale));
  [canvas.width, canvas.height] = source.slice(2);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const colors = [];
  for (const time of times) {
    // "seeked" can fire before the new picture is the one that gets drawn.
    await new Promise((resolve) => { video.requestVideoFrameCallback(resolve); video.currentTime = time; });
    ctx.drawImage(video, ...source, 0, 0, canvas.width, canvas.height);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    colors.push([0, 1, 2].map((channel) => data.reduce((sum, value, index) => index % 4 === channel ? sum + value : sum, 0) / (data.length / 4)));
  }
  return { colors, duration: video.duration, width: video.videoWidth, height: video.videoHeight };
}, { times, area: [x, y, width, height] });

test.describe("video export", () => {
  needsEncoder();
  test.setTimeout(90000);

  test("a whole work becomes a playable file with the right length", async ({ page }) => {
    await openWork(page, { scenes: ["title", "scene"] });
    // 4 s title + 0.2 s typing + 0.9 s hold + 0.5 s pause + 0.1 s typing + 0.9 s hold + 0.8 s ending.
    await expect(page.locator(".video-summary strong")).toHaveText("0:07");
    const { name, bytes } = await exportWork(page);
    expect(name).toBe("第一集-试播.mp4");
    expect(bytes.subarray(4, 8).toString()).toBe("ftyp");
    expect(bytes.indexOf("moov")).toBeLessThan(bytes.indexOf("mdat"));
    const result = await sample(page, [0.1, 2, 3.9], [300, 300, 680, 130]);
    expect(result.width / result.height).toBeCloseTo(16 / 9, 2);
    expect(Math.abs(result.duration - 7.4)).toBeLessThan(0.05);
    const [before, shown, after] = result.colors.map(([red]) => red);
    expect(before).toBeLessThan(12);
    expect(shown).toBeGreaterThan(60);
    expect(after).toBeLessThan(12);
  });

  test("the second line replaces the first after its pause", async ({ page }) => {
    await openWork(page, { scenes: ["scene"] });
    await exportWork(page);
    // Right of two characters, under the first line's third and fourth.
    const { colors } = await sample(page, [0.02, 0.9, 1.4, 2.4], [316, 568, 44, 24]);
    const [start, first, pause, second] = colors.map(([red]) => red);
    expect(start).toBeLessThan(8);
    expect(first).toBeGreaterThan(15);
    expect(pause).toBeLessThan(8);
    expect(second).toBeLessThan(8);
  });

  for (const background of ["moving.mp4", "moving.gif"]) test(`${background} keeps moving in the video`, async ({ page }) => {
    await openWork(page, { background, scenes: ["scene"] });
    await exportWork(page);
    const { colors } = await sample(page, [0.5, 1.5, 2.5], [10, 100, 100, 100]);
    const [red, blue, again] = colors;
    for (const color of [red, again]) { expect(color[0]).toBeGreaterThan(180); expect(color[2]).toBeLessThan(60); }
    expect(blue[2]).toBeGreaterThan(180);
    expect(blue[0]).toBeLessThan(60);
  });

  test("an export can be stopped and started again", async ({ page }) => {
    await openWork(page, { scenes: ["title", "scene"] });
    await page.getByRole("button", { name: "开始导出" }).click();
    await page.getByRole("button", { name: "停止导出" }).click();
    await expect(page.getByRole("button", { name: "开始导出" })).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
    await page.getByRole("button", { name: "只要这一幕" }).click();
    await expect(page.locator(".video-summary strong")).toHaveText("0:03");
    await exportWork(page);
    await page.getByRole("button", { name: "关闭导出视频" }).click();
    await expect(page.getByLabel("第 1 句台词", { exact: true })).toBeEnabled();
  });
});

test("a browser without an encoder says what to do", async ({ page }) => {
  await page.addInitScript(() => { delete window.VideoEncoder; });
  await openWork(page, { scenes: ["scene"] });
  await page.getByRole("button", { name: "开始导出" }).click();
  await expect(page.getByRole("alert")).toContainText("Chrome 或 Edge");
  await expect(page.getByRole("button", { name: "开始导出" })).toBeEnabled();
});

test("pace only changes how long unattended lines stay", async ({ page }) => {
  await page.goto("/");
  const result = await page.evaluate(async () => {
    const { createEpisodeEntry, createScene, DEFAULT_EPISODE } = await import("/src/model.ts");
    const { buildTimeline } = await import("/src/videoTimeline.ts");
    const line = createScene(); line.dialogue.text = "一二三四五六七八九十"; line.dialogue.charactersPerSecond = 10; line.dialogue.pause = 2;
    const auto = { ...line, dialogue: { ...line.dialogue, auto: true } };
    const silent = createScene(); silent.dialogue.enabled = false; silent.dialogue.pause = 5;
    const title = createEpisodeEntry(DEFAULT_EPISODE);
    const lengths = (pace) => buildTimeline([line, auto, silent, title], pace).segments.map(({ durationMs }) => Math.round(durationMs));
    return { quick: lengths("quick"), normal: lengths("normal"), empty: buildTimeline([], "normal").durationMs };
  });
  expect(result).toEqual({ quick: [3930, 3900, 1560, 4000], normal: [4550, 3900, 2600, 4000], empty: 0 });
});

test("reordered frames keep their presentation time", async ({ page }) => {
  await page.goto("/");
  const bytes = await page.evaluate(async () => {
    const { writeMp4 } = await import("/src/mp4.ts");
    const samples = [0, 3, 1, 2, 4].map((frame) => ({ frame, key: frame === 0, data: new Uint8Array([frame]) }));
    const blob = writeMp4({ codec: "avc1", config: new Uint8Array(8), width: 64, height: 36, fps: 2 }, samples);
    return [...new Uint8Array(await blob.arrayBuffer())];
  });
  const file = Buffer.from(bytes);
  const at = (type, skip) => file.indexOf(type) + 4 + skip;
  const shift = file.readInt32BE(at("elst", 12));
  const rows = file.readUInt32BE(at("ctts", 4));
  const offsets = Array.from({ length: rows }, (_, index) => at("ctts", 8) + index * 8)
    .flatMap((position) => Array(file.readUInt32BE(position)).fill(file.readUInt32BE(position + 4)));
  expect(offsets.map((offset, index) => (index * 1000 + offset - shift) / 1000)).toEqual([0, 3, 1, 2, 4]);
  // Two frames per chunk: every chunk offset must land on its first sample.
  const chunks = Array.from({ length: 3 }, (_, index) => file[file.readUInt32BE(at("stco", 8) + index * 4)]);
  expect(chunks).toEqual([0, 1, 4]);
});
