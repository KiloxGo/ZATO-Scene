import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "信号档案 — 图像与界面生成工具",
  description: "分别生成紫蓝颗粒背景、Episode 章节标题与视觉小说对话画面。所有照片均在浏览器本地处理。",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
