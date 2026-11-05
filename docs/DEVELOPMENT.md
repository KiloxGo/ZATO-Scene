# 开发与维护

## 本地开发

需要 Node.js 22.13 或更新版本：

```bash
npm ci
npm run dev
```

编辑器顶部的圆圈 **i / 使用教程** 可打开截图式操作幻灯片：每页用数字标出操作位置，下方配文字说明；支持按钮、键盘左右键和触屏滑动切换。窗口尺寸在翻页时保持一致，教程不会主动弹出。最后一页可追加示例作品，不覆盖现有序列，并支持撤销。

## 使用与保存

- 章节标题可直接导出黑底或透明 PNG；加入场景序列后可与对话场景一起播放。
- 桌面侧栏按“内容／素材／样式”切换，组件采用独立分区，手机从底部切换对应面板和序列。平板随可用空间调整为两栏或上下布局。
- 素材区将“原作素材／本地素材”分开浏览，上传入口展示当前文件；人物位置和缩放放在素材浏览器之前。播放位于预览下方，导出统一从顶部进入。
- 草稿、作品和当前工作区自动保存在当前浏览器的 IndexedDB。清理网站数据会移除这些内容，换设备前请导出工程。
- `.zato.json` 包含作品、草稿及其引用的素材，可再次导入编辑；HTML 用于独立播放，PNG 用于分享静态画面。
- 直接播放和 HTML 播放共用网页原生对话文字，字号、行距和换行随舞台尺寸同步调整。画面使用 2560 × 1440 播放画布，HTML 内嵌无损 PNG；静态 PNG 导出仍为 1280 × 720。
- 撤销／重做记录仅在当前会话中保留，最多 60 步；输入框外可使用 ⌘ / Ctrl + Z 和 Shift + ⌘ / Ctrl + Z。
- 导入工程前会校验数据，作品和素材在同一事务中写入。读取失败时暂停自动保存，损坏素材单独报告。

## 验证

首次运行浏览器测试前安装浏览器引擎：

```bash
npx playwright install chromium webkit
npm run lint
npm test
```

`npm test` 包含 TypeScript 检查、生产构建、静态产物检查和 Chromium / WebKit 浏览器回归。浏览器测试覆盖主动打开教程、草稿恢复、存储异常、撤销恢复、素材复用、工程往返、多个屏幕尺寸，以及直接播放和离线 HTML 对话文字的截图一致性。

本机已有 Chrome 时，也可使用 `PLAYWRIGHT_CHROMIUM_CHANNEL=chrome npm test`。CI 会安装 Chromium 和 WebKit 引擎后执行完整检查。

## 更新教程截图

截图来自真实编辑器，桌面和手机各有 7 页，位于 `public/tutorial/`。修改界面后，先启动本地开发服务，再运行：

```bash
PLAYWRIGHT_CHROMIUM_CHANNEL=chrome npm run tutorial:capture
```

截图脚本使用独立的临时浏览器会话创建示例，标注对应控件后截图，不会访问或修改用户的浏览器数据。可通过 `TUTORIAL_BASE_URL` 指定开发服务地址。

## GitHub Pages

项目只发布 Vite 构建生成的 `dist/`，无需 Node.js 服务、数据库服务或服务端 API。Node.js 只用于开发、测试和构建。编辑数据保存在访问者浏览器的 IndexedDB，素材处理与导出在本地进行。

现有部署使用自定义域名 `zato.kilox.top`：

1. 在仓库 Settings → Pages 中选择 GitHub Actions 作为部署来源。
2. 推送到 `main`，由 `.github/workflows/deploy-pages.yml` 安装依赖、检查代码、执行测试并上传 `dist/`。
3. `public/CNAME` 随构建发布；在 Pages 设置中维护相同的自定义域名及对应 DNS。

`vite.config.ts` 的 `base: "/"` 与当前自定义域名的根路径一致。若改用 `https://<user>.github.io/<repo>/`，还需要一起调整 Vite 的 base 和代码中的绝对资源路径，包括字体、原作素材、教程图片与品牌图片；仅修改 base 不够。

HTML 导出包含播放所需的画面和动态背景，可下载后独立打开；工程文件用于备份或换设备继续编辑。自动保存不在不同设备或浏览器之间同步。

## 网站图标

`public/favicon-32.png` 使用 2026-11-05 由维护者指定的角色头像裁剪图；`index.html` 显式声明 PNG 图标、ICO 回退和 Apple touch icon。`favicon.svg` 是嵌入同一张头像的自包含 SVG，图标不依赖外部图片服务。更新头像时应同步这些尺寸文件与图标链接的版本参数。
