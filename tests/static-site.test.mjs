import assert from "node:assert/strict";
import { access, readFile, readdir } from "node:fs/promises";
import test from "node:test";

test("builds a self-contained static site", async () => {
  const html = await readFile(new URL("../dist/index.html", import.meta.url), "utf8");
  assert.match(html, /Z\.A\.T\.O\. Game Scene Generator/);
  assert.match(html, /<script[^>]+src="\/assets\//);
  assert.doesNotMatch(html, /vinext|wrangler|cloudflare/i);
  await access(new URL("../dist/CNAME", import.meta.url));
  assert.equal((await readFile(new URL("../dist/CNAME", import.meta.url), "utf8")).trim(), "zato.kilox.top");
});

test("emits application assets", async () => {
  const assets = await readdir(new URL("../dist/assets", import.meta.url));
  assert.ok(assets.some((name) => name.endsWith(".js")));
  assert.ok(assets.some((name) => name.endsWith(".css")));
  await access(new URL("../dist/brand/zato-game-scene-generator.png", import.meta.url));
  await access(new URL("../dist/fonts/zato-cour.ttf", import.meta.url));
});

test("ships the original asset catalog", async () => {
  const manifest = JSON.parse(await readFile(new URL("../public/original-assets/manifest.json", import.meta.url), "utf8"));
  assert.ok(manifest.assets.length >= 300);
  assert.ok(manifest.assets.some((asset) => asset.kind === "background"));
  assert.ok(manifest.assets.some((asset) => asset.kind === "sprite"));
  assert.ok(manifest.assets.some((asset) => asset.kind === "portrait"));
  const sample = manifest.assets[0].url.replace(/^\//, "");
  await access(new URL(`../public/${sample}`, import.meta.url));
  await access(new URL(`../dist/${sample}`, import.meta.url));
});

test("ships annotated tutorial screenshots for desktop and mobile", async () => {
  for (const device of ["desktop", "mobile"]) {
    for (const name of ["title", "type", "background", "sprites", "dialogue", "sequence", "export"]) {
      const png = await readFile(new URL(`../dist/tutorial/${device}/${name}.png`, import.meta.url));
      assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
      assert.equal(png.readUInt32BE(16), device === "desktop" ? 1280 : 390);
      // Browser screenshot bounds may round an edge by one CSS pixel.
      assert.ok(Math.abs(png.readUInt32BE(20) - 480) <= 1);
    }
  }
});
