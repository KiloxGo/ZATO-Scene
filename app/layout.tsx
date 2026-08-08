import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const host = requestHeaders.get("host") ?? "localhost:3000";
  const protocol = requestHeaders.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const previewImage = `${protocol}://${host}/signal-archive-og.png`;

  return {
    title: "Signal Archive — Visual Scene Laboratory",
    description: "把现实照片转换成极夜记忆，并编辑章节标题、日期与视觉小说对话。所有图片均在浏览器本地处理。",
    openGraph: {
      title: "Signal Archive — Visual Scene Laboratory",
      description: "把现实照片转译为颗粒、阈值化、梦核般的档案画面。",
      type: "website",
      images: [{ url: previewImage, width: 1536, height: 1024, alt: "Signal Archive visual scene laboratory" }],
    },
    twitter: {
      card: "summary_large_image",
      title: "Signal Archive — Visual Scene Laboratory",
      description: "一个浏览器内运行的梦核视觉场景编辑器。",
      images: [previewImage],
    },
  };
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
