import { useEffect, useRef, useState } from "react";
import { Modal } from "./Modal";

const slides = [
  {
    id: "title", title: "填写章节标题", category: "章节标题",
    description: "选择「章节标题」，输入编号和标题，预览会同步更新。只制作标题图时，可以直接导出 PNG。",
    notes: ["在这里填写章节编号和标题。"],
  },
  {
    id: "type", title: "调整文字的印刷质感", category: "字形与样式",
    description: "打开「样式」，通过字号、字距、油墨磨损和水平错片调整效果。电脑在侧栏切换，手机在底部切换。",
    notes: ["拖动滑块，或点击右侧数值直接输入。", "点击 ↺，将这一项恢复为默认值。"],
  },
  {
    id: "background", title: "为场景选择背景", category: "背景素材",
    description: "切换到「场景编辑」的「素材」。可以上传图片、GIF 或视频，也可以在「原作素材／本地素材」之间切换。",
    notes: ["从设备中选择背景文件。", "按名称搜索原作背景或 CG，点击缩略图即可使用。"],
  },
  {
    id: "sprites", title: "添加和管理人物", category: "人物立绘",
    description: "在「素材」中打开「立绘」开关，添加图层并选择人物。位置、大小和翻转在当前图层下方调整，素材库在更下方。",
    notes: ["每点击一次，添加一个人物图层。", "选择要编辑的图层；右侧按钮可隐藏、调整层级或删除。"],
  },
  {
    id: "dialogue", title: "写下人物的对话", category: "对话内容",
    description: "打开「内容」，在「对话框」中编辑文字，还可以编辑作品信息、姓名牌和日期。播放时会按设定速度逐字显示。",
    notes: ["在这里输入对话，支持换行。"],
  },
  {
    id: "sequence", title: "把场景排成一段故事", category: "序列与播放",
    description: "用预览下方的「加入序列」收录当前画面。手机上打开「序列」查看所有场景；播放时点击画面，先显示完整对话，再进入下一幕。",
    notes: ["点击卡片继续编辑；拖动或使用左移、右移调整顺序。", "从第一幕开始播放整部作品。"],
  },
  {
    id: "export", title: "保存与导出", category: "备份与分享",
    description: "点击顶部「导出」选择格式。自动保存只属于当前设备和浏览器，换设备前请导出工程。",
    notes: ["PNG：分享当前画面；章节还支持透明底。", "工程：包含草稿与素材，可再次导入编辑。", "HTML：将场景序列打包成一个可播放文件。"],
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
