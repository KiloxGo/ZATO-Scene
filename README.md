# Z.A.T.O. Scene Studio

> I’ll love this world with everything I’ve got.
>
> — Asya，*Z.A.T.O.*，见[原作文本库](https://dayli.ly/zato-script/)。

[在线创作](https://zato.kilox.top/) · [bilibili 演示](https://www.bilibili.com/video/BV1VnuG6SEBU/) · [原作](https://nopanamaman.itch.io/z-a-t-o-i-love-the-world-and-everything-in-it)

从远处看，一条起伏的线会逐渐变得笔直。距离抹平了它的波动，却没有替沿着它走过的人走过任何一步。

这个小工具想把视线放近一些。一条街道、一个站在画面里的人、一句还没有说完的话，都可以值得停留。为它们安排一个日期，留出一段沉默，再让文字一字一字地出现。那些容易被略过的瞬间，也就有了自己的长度。

我们不知道一句话最终会抵达哪里。但当你把它写下来、交给另一个人打开，一次微小的传递就已经发生。

愿你也能收到回声。

## 留下一段故事

这是一个在浏览器里制作 Z.A.T.O. 风格章节标题与对话场景的同人工具。选择背景、放上人物、写下对话，将画面排成序列，就可以播放或分享。

1. 打开[编辑器](https://zato.kilox.top/)，选择「章节标题」或「场景编辑」。
2. 在「内容／素材／样式」之间切换。桌面使用侧栏，手机使用底部导航。
3. 点击预览下方的「加入序列」，把画面接成自己的故事。
4. 点击「播放作品」预览；从顶部「导出」保存或分享。

顶部的 **ⓘ 使用教程** 提供带操作标注的截图幻灯片，支持左右切换。你需要时再打开它。

| 格式 | 带走什么 |
| --- | --- |
| PNG | 当前画面，1280 × 720；章节标题也支持透明底。 |
| HTML | 可以在浏览器独立打开的作品，包含逐字对话、雪花与动态背景。 |
| `.zato.json` | 作品、草稿和引用的素材，可以重新导入继续编辑。 |

创作内容保存在当前浏览器，不上传用户图片。自动保存留在这台设备上；换设备或清理浏览器数据前，请导出工程备份。

## 让它在你的电脑上亮起来

需要 Node.js 22.13 或更新版本：

```bash
npm ci
npm run dev
```

```bash
npm run build    # 生成可部署的 dist/
npm run preview  # 预览生产构建
```

这是一个纯静态网站，可以部署到 GitHub Pages。当前仓库通过 GitHub Actions 发布到自定义域名 `zato.kilox.top`，无需后端服务。默认仓库子路径的部署调整、测试方法和教程截图更新方式，见[开发与维护](docs/DEVELOPMENT.md)。

## 信号来自哪里

原作 **Z.A.T.O. // I Love the World and Everything In It** 由 [Ferry / Nopanamaman](https://nopanamaman.itch.io/z-a-t-o-i-love-the-world-and-everything-in-it) 创作。这个项目从中借来画面的形式，也借来对微小事物的注视。

开篇的署名引句与“观察、波动、信号”的创作意象参考 [daylily 整理的游戏文本库](https://dayli.ly/zato-script/)；中文序言为本项目撰写。文本库包含完整剧情，阅读前请留意剧透。

感谢原作者，也感谢每一个愿意继续写下去的人。游戏角色、图像与原作文本归各自权利人所有。
