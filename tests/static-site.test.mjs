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

test("keeps the editor local-first and exportable", async () => {
  const app = await readFile(new URL("../src/App.tsx", import.meta.url), "utf8");
  assert.match(app, /canvas\.toDataURL\("image\/png"\)/);
  assert.match(app, /localStorage\.setItem/);
  assert.match(app, /type Mode = "episode" \| "dialogue"/);
  assert.match(app, /transparentEpisode/);
  assert.match(app, /image\/png,image\/jpeg,image\/webp/);
});

test("emits application assets", async () => {
  const assets = await readdir(new URL("../dist/assets", import.meta.url));
  assert.ok(assets.some((name) => name.endsWith(".js")));
  assert.ok(assets.some((name) => name.endsWith(".css")));
  await access(new URL("../dist/brand/zato-game-scene-generator.png", import.meta.url));
  await access(new URL("../dist/fonts/zato-cour.ttf", import.meta.url));
});
