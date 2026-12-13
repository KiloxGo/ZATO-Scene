import { useEffect, useRef, useState } from "react";
import { Modal } from "./Modal";

const slides = [
  {
    id: "dialogue", title: "像写剧本一样写", category: "台词",
    description: "整部作品就是一篇剧本，从上到下连着写。回车是下一句，背景和人物自动沿用，也可以直接粘贴整段剧本。",
    notes: ["左边填说话人，留空就是独白；小头像表示这一句换了表情。", "正在写的那一句下面，可以设沉默、自动接下一句，或从这句播放。"],
  },
  {
    id: "background", title: "点画面，换地方", category: "背景",
    description: "点画面上的背景，下方的抽屉里就会出现可选的地方。「用自己的图」支持图片、GIF 和视频。",
    notes: ["点一张就换上；作品里用过的地方排在最前面。", "「全部背景」可以搜索原作素材，「色调」和「微调」用来调整画面。"],
  },
  {
    id: "sprites", title: "点人物，换表情", category: "人物",
    description: "在画面上拖动人物摆放，拖右上角的小方块缩放。点一下人物，抽屉里就是 TA 的表情和服装。",
    notes: ["表情从正在写的这一句开始变，之前的不受影响。", "「离场」让人物从这一句起不在画面上；精确位置在「微调」里。"],
  },
  {
    id: "type", title: "头像、名字、日期和雪", category: "添加与微调",
    description: "抽屉顶上的标签一直都在：人物、头像、名字、日期、飘雪、台词框。带亮点的是这一幕已经有的，没有的点进去就能加。",
    notes: ["点标签切换要调的内容；「台词框」里的字号、位置和逐字速度默认改整部作品。", "「这一幕」列出已有的东西，点哪一张就调哪一样。"],
  },
  {
    id: "title", title: "加一个章节标题", category: "章节标题",
    description: "在剧本开头或任意一幕后面点「＋ 章节标题」，直接填编号和名字。字号、字距、油墨磨损和水平错片在下方的抽屉里，点 ↺ 恢复默认。",
    notes: ["在剧本里填写章节编号和标题。"],
  },
  {
    id: "sequence", title: "把场景排成一段故事", category: "幕与顺序",
    description: "每一幕写完后点「＋ 下一幕」，人物会跟过去。幕多了以后，用「目录」跳转和排序。",
    notes: ["点一下跳到那一幕；拖动，或用抽屉里的「上移」「下移」调整顺序。", "从第一幕开始播放整部作品。"],
  },
  {
    id: "export", title: "保存与导出", category: "备份与分享",
    description: "点击顶部「导出」选择格式。自动保存只属于当前设备和浏览器，换设备前请导出工程。",
    notes: ["视频：直接生成 MP4，不用录屏；只要一张图时，选下面的 PNG。", "HTML：将整部作品打包成一个可播放文件。", "工程：包含剧本与素材，可再次导入编辑。"],
  },
] as const;

export function InfoIcon() {
  return <svg viewBox="0 0 24 24" width="22" height="22" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="9.5" stroke="currentColor" strokeWidth="1.5" /><path d="m10.8 10.5 2.1-.5-1.5 7h1.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /><circle cx="13" cy="7" r="1" fill="currentColor" /></svg>;
}

export function Tutorial({ onClose, onExample }: { onClose: () => void; onExample: () => Promise<void> }) {
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const slide = slides[index];
  const move = (direction: number) => setIndex((current) => Math.max(0, Math.min(slides.length - 1, current + direction)));

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        const direction = event.key === "ArrowRight" ? 1 : -1;
        setIndex((current) => Math.max(0, Math.min(slides.length - 1, current + direction)));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <Modal title="使用教程" onClose={onClose} className="tutorial-modal">
      <section className="tutorial-deck" aria-label="操作图解" aria-roledescription="轮播图"
        onTouchStart={(event) => { touch.current = event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null; }}
        onTouchEnd={(event) => {
          if (!touch.current || event.changedTouches.length !== 1) return;
          const dx = event.changedTouches[0].clientX - touch.current.x;
          const dy = event.changedTouches[0].clientY - touch.current.y;
          touch.current = null;
          if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) move(dx < 0 ? 1 : -1);
        }}>
        <figure className="tutorial-screenshot">
          <picture>
            <source media="(max-width: 759px)" srcSet={`/tutorial/mobile/${slide.id}.png`} />
            <img src={`/tutorial/desktop/${slide.id}.png`} width={1280} height={480}
              alt={`${slide.title}的实际页面截图，操作位置已用数字标出，说明见下方。`} />
          </picture>
          <figcaption><span>{slide.category}</span><a href={`/tutorial/desktop/${slide.id}.png`} className="tutorial-original tutorial-original-desktop" target="_blank" rel="noreferrer">查看大图 ↗</a><a href={`/tutorial/mobile/${slide.id}.png`} className="tutorial-original tutorial-original-mobile" target="_blank" rel="noreferrer">查看大图 ↗</a></figcaption>
        </figure>
        <article className="tutorial-caption" aria-live="polite" aria-atomic="true">
          <div className="tutorial-step-title"><span>{String(index + 1).padStart(2, "0")}</span><h3>{slide.title}</h3></div>
          <p>{slide.description}</p>
          <ol className="tutorial-callouts">{slide.notes.map((note, item) => <li key={note}><span aria-hidden="true">{item + 1}</span>{note}</li>)}</ol>
          {index === slides.length - 1 && <button className="tutorial-example" disabled={busy} onClick={async () => {
            setBusy(true);
            try { await onExample(); onClose(); } finally { setBusy(false); }
          }}>{busy ? "准备中…" : "添加示例作品 →"}</button>}
        </article>
      </section>
      <footer className="tutorial-pagination">
        <button type="button" aria-label="上一页" disabled={index === 0} onClick={() => move(-1)}><span aria-hidden="true">←</span><span className="tutorial-page-label">上一页</span></button>
        <div className="tutorial-progress"><div className="tutorial-dots" role="group" aria-label="选择教程页">{slides.map((item, position) => <button key={item.id} aria-label={`第${position + 1}页：${item.title}`} aria-current={index === position ? "step" : undefined} onClick={() => setIndex(position)}><span /></button>)}</div><span className="tutorial-page-count" aria-label={`第 ${index + 1} 页，共 ${slides.length} 页`}>{String(index + 1).padStart(2, "0")} / {String(slides.length).padStart(2, "0")}</span></div>
        <button type="button" aria-label="下一页" disabled={index === slides.length - 1} onClick={() => move(1)}><span className="tutorial-page-label">下一页</span><span aria-hidden="true">→</span></button>
      </footer>
    </Modal>
  );
}
