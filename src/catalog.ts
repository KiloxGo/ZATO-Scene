import type { OriginalAsset } from "./originalAssets";

/** Plain names for the places people start from; the rest stay searchable by file name. */
const PLACES: Record<string, string> = {
  street: "街道", mainstreet_ppl: "大街", dvor: "院子", dvornight: "夜里的院子", school: "学校", classroom: "教室",
  sch_corridor: "走廊", library: "图书馆", asyaroomday: "阿莎雅的房间", asyaroomnight: "阿莎雅的房间 · 夜", marinahome: "玛丽娜家",
  marinakitchen: "玛丽娜家厨房", playground: "游乐场", cinema: "电影院", cafe1: "咖啡馆", store: "商店", stairs: "楼梯",
  garages: "车库", roofs: "屋顶", roofsnight: "屋顶 · 夜", tower: "铁塔", phone: "电话", polarnight: "极夜", tundra: "冻原",
};
const OUTFITS: Record<string, string> = {
  uniform: "校服", "uniform-d": "校服 · 垂手", coat: "大衣", "coat-d": "大衣 · 垂手", home: "居家", jacket: "外套", 立绘: "",
};

export const isPlace = (asset: OriginalAsset) => asset.kind === "background" && asset.group === "背景";

export function featuredPlaces(assets: OriginalAsset[]) {
  const byName = new Map(assets.filter(isPlace).map((asset) => [asset.name, asset]));
  return Object.keys(PLACES).flatMap((name) => byName.get(name) ?? []);
}

/** The bare file name of a background, or its plain name when it has one. */
export function placeName(name = "") {
  const bare = name.replace(/^\[原作\] (背景|CG) - /, "");
  return PLACES[bare] ?? bare.replace(/\.[a-z0-9]{2,4}$/i, "");
}

/** "玛丽娜 · uniform" becomes the person and what they wear. */
export function describeFigure(group: string) {
  const [person, outfit = ""] = group.split(" · ");
  const worn = OUTFITS[outfit] ?? outfit;
  return { person, label: worn ? `${person} · ${worn}` : person };
}

// Everyday faces first; blurred and colourless effect frames last.
const rank = (name: string) => /neutral/.test(name) ? 0 : /blur|bw|gray|_red$|^(fbodgray|red|despairr|blank)$/.test(name) ? 2 : 1;
export const byEverydayFace = (a: OriginalAsset, b: OriginalAsset) => rank(a.name) - rank(b.name);
