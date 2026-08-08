# Z.A.T.O. Game Scene Generator

浏览器端的 Z.A.T.O. 风格章节标题与游戏场景生成器。照片处理、画面合成和 PNG 导出全部在本地浏览器中完成，不上传用户图片。

## 本地开发

需要 Node.js 22：

```bash
npm ci
npm run dev
```

常用命令：

- `npm run build`：类型检查并生成 `dist/` 静态站点
- `npm test`：构建并检查静态产物、域名文件和核心导出能力
- `npm run lint`：检查 React、TypeScript 与无障碍问题
- `npm run preview`：本地预览 `dist/`

## GitHub Pages

`.github/workflows/deploy-pages.yml` 会在 `main` 分支更新时构建并发布 `dist/`。首次使用时，在仓库的 **Settings → Pages → Build and deployment** 中选择 **GitHub Actions**。

自定义域名已经写入 `public/CNAME`：

```text
zato.kilox.top
```

还需要完成两项外部配置：

1. 在仓库 **Settings → Pages → Custom domain** 中填写 `zato.kilox.top`。
2. 在 `kilox.top` 的 DNS 服务商处创建 `CNAME`：名称 `zato`，目标为 `<你的 GitHub 用户名>.github.io`，不要附加仓库名。

DNS 生效后，在 Pages 设置中启用 **Enforce HTTPS**。
