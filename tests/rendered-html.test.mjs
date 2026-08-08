import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

async function render() {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request("http://localhost/", { headers: { accept: "text/html" } }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
}

test("server-renders the visual scene laboratory", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /Signal Archive — Visual Scene Laboratory/i);
  assert.match(html, /SIGNAL ARCHIVE/);
  assert.match(html, /LIVE COMPOSITE/);
  assert.match(html, /本地照片/);
  assert.doesNotMatch(html, /react-loading-skeleton|Building your site/i);
});

test("keeps the editor local-first and exportable", async () => {
  const [page, layout, packageJson] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/layout.tsx", import.meta.url), "utf8"),
    readFile(new URL("../package.json", import.meta.url), "utf8"),
  ]);

  assert.match(page, /canvas\.toDataURL\("image\/png"\)/);
  assert.match(page, /localStorage\.setItem/);
  assert.match(page, /application\/json/);
  assert.match(page, /image\/png,image\/jpeg,image\/webp/);
  assert.match(layout, /signal-archive-og\.png/);
  assert.doesNotMatch(packageJson, /react-loading-skeleton/);
});
