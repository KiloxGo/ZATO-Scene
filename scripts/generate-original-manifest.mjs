import { readdir, writeFile } from "node:fs/promises";
import path from "node:path";

const root = new URL("../public/original-assets/", import.meta.url);
const output = new URL("manifest.json", root);
const characterNames = {
  asya: "阿莎雅",
  garin: "瓦季姆", // Vadim Garin: the game files use his surname.
  ira: "伊拉",
  lev: "列夫",
  marina: "玛丽娜",
  tosya: "托夏",
};

async function walk(directory, prefix = "") {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const relative = path.posix.join(prefix, entry.name);
    if (entry.isDirectory()) files.push(...await walk(new URL(`${entry.name}/`, directory), relative));
    else if (entry.name.toLowerCase().endsWith(".png")) files.push(relative);
  }
  return files;
}

function makeEntry(relativePath) {
  const parts = relativePath.split("/");
  const fileName = parts.at(-1).replace(/\.png$/i, "");
  if (parts[0] === "bgs") {
    return { id: `original:${relativePath}`, kind: "background", group: "背景", name: fileName, url: `/original-assets/${relativePath}` };
  }
  if (parts[0] === "cgs") {
    return { id: `original:${relativePath}`, kind: "background", group: "CG", name: fileName, url: `/original-assets/${relativePath}` };
  }
  if (parts[0] !== "sprites" || parts[1] === "snow") return null;
  const character = characterNames[parts[1]] ?? parts[1];
  if (parts[1] === "asya" && fileName.startsWith("side as ")) {
    return { id: `original:${relativePath}`, kind: "portrait", group: `${character}头像`, name: fileName.replace(/^side as /, ""), url: `/original-assets/${relativePath}` };
  }
  const costume = parts.length > 3 ? parts.slice(2, -1).join(" · ") : "立绘";
  return { id: `original:${relativePath}`, kind: "sprite", group: `${character} · ${costume}`, name: fileName, url: `/original-assets/${relativePath}` };
}

const files = await walk(root);
const assets = files.map(makeEntry).filter(Boolean).sort((a, b) => a.group.localeCompare(b.group, "zh-CN") || a.name.localeCompare(b.name, "zh-CN"));
await writeFile(output, `${JSON.stringify({ version: 1, assets }, null, 2)}\n`, "utf8");
console.log(`Generated ${assets.length} original asset entries.`);
