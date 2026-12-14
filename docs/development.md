# SkyPDF 开发指南

[返回项目首页](../README.md) · [下载目录](../releases/) · [安装包 SHA-256](../releases/SHA256SUMS)

网页版和 Chrome 扩展共用 HTML、样式和阅读逻辑。扩展只增加了 Manifest V3 配置、图标和接管 PDF 链接的后台脚本。所有命令均在项目根目录执行。

## 从源码运行

使用 Node.js 22.13 或更新版本和 npm。首次执行 `npm ci` 会按锁文件重建依赖，之后按需运行下表中的命令。

| 命令 | 用途 |
| --- | --- |
| `npm run dev` | 启动 Vite，打开终端显示的本地地址 |
| `npm run build` | 生成静态站点 `dist/` |
| `npm run preview` | 在本地查看已构建的 `dist/` |
| `npm run plugin` | 生成独立的 `plugin/`，无需先构建网页版 |
| `npm run screenshots` | 使用本机 Chrome 从当前 `dist/` 重新生成 README 的三张展示图 |

静态服务器需要以 JavaScript MIME 类型提供 `.mjs` 文件。部署时保留整个目录结构，尤其是 `assets/` 里的 PDF.js 工作线程，以及 `pdfjs/` 下的字体、字符映射、色彩配置和 WASM 文件。

扩展开发时在 `chrome://extensions/` 加载生成的 `plugin/`。修改源码后重新构建、重新加载扩展并刷新 PDF 标签页。直接修改 `plugin/` 的内容会在下次构建时丢失。

## 目录与职责

| 位置 | 内容 |
| --- | --- |
| [index.html](../index.html)、[src/main.js](../src/main.js) | 阅读器入口、文档生命周期、工具栏、下载和打印 |
| [src/reading.js](../src/reading.js)、[src/memory.js](../src/memory.js) | 布局、俯瞰、跳转历史和阅读位置恢复 |
| [src/rail.js](../src/rail.js)、[src/spine.js](../src/spine.js) | 刻度、命中判定、章节、注释和标签的位置 |
| [src/thumbnails.js](../src/thumbnails.js) | 页面预取、压缩缓存、俯瞰缩略图 |
| [src/search.js](../src/search.js)、[src/tags.js](../src/tags.js) | 全文搜索、高亮和可拖动标签 |
| [src/](../src/) 下的 CSS 和 [assets/](../src/assets/) | 界面样式、站点图标及首页插图 |
| [extension/](../extension/) | Chrome 扩展清单和后台重定向规则 |
| [vite.config.mjs](../vite.config.mjs)、[scripts/](../scripts/) | 资源复制、扩展打包、示例教材和展示图生成 |
| [tests/](../tests/) | 网页、扩展和字体回归测试 |
| [docs/images/](images/) | README 截图和字体问题对照图 |
| [releases/](../releases/) | 按版本归档的可下载 ZIP 和校验值 |

`dist/`、`plugin/` 和 `public/` 中自动复制的 PDF.js 资源可由源码重建。测试输出放在 `tmp/`。这些文件无需随源码分发。

## 验证改动

### 网页版

```sh
npm run build
npm test
```

测试会启动本地预览服务器，用本机 Chrome 打开自动生成的 500 页教材、带目录和批注的文档及纯图片扫描件，检查搜索、快速翻阅、模式切换和跳转恢复。下载测试逐字节核对文件，打印测试检查交给浏览器的 PDF 数据并拦截最终打印调用。

### Chrome 扩展

使用 Playwright 下载的完整 Chromium，在独立的临时配置中测试本地和在线 PDF、阅读记忆、标签及搜索。请在 `npm ci` 之后安装测试浏览器。

**PowerShell**

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH="$PWD/node_modules/.test-browsers"
node node_modules/playwright-core/cli.js install chromium --no-shell
npm.cmd run plugin
npm.cmd run test:plugin
```

**Bash**

```sh
export PLAYWRIGHT_BROWSERS_PATH="$PWD/node_modules/.test-browsers"
node node_modules/playwright-core/cli.js install chromium --no-shell
npm run plugin
npm run test:plugin
```

### 字体和数学公式

在部分浏览器中，PDF.js 工作线程构建字体表时会因缺少 `Math.sumPrecise` 而失败。典型现象是连字消失、箭头变成感叹号、求和符号变成 X。1.0.1 的主页面和工作线程均使用 PDF.js 兼容构建，Linux 桌面端还会直接绘制内嵌字体的字形轮廓。

| 缺少兼容处理 | 1.0.1 |
| --- | --- |
| ![旧版出现的连字与求和符号错误](images/font-before.png) | ![修复后的连字、上下标和求和公式](images/font-after.png) |

在上面的扩展测试环境中安装 pdfLaTeX 和 Poppler。以下命令生成 [LaTeX 样张](../tests/test-fonts.tex) 和参考图，再比较正文、书脊预览并检查文字搜索。

```sh
mkdir -p tmp/pdfs
pdflatex -no-shell-escape -halt-on-error -output-directory=tmp/pdfs tests/test-fonts.tex
pdftoppm -png -singlefile -r 144 tmp/pdfs/test-fonts.pdf tmp/pdfs/reference
npm run test:fonts
```

默认测试在扩展的临时副本中模拟主页面和工作线程都缺少该 API。设置 `TEST_CHROME` 为指定 Chrome for Testing 的可执行文件路径时，会直接验证未修改的构建产物。

## 预览与内存

每份文档按打开时的显示环境选定一种预览分辨率，目标宽度 640～800 像素，高度上限 1200 像素。指针快速移动时优先处理最新目标。后台先准备指针附近、阅读位置附近和目录起始页，再逐页处理全书。首次访问尚未完成渲染的页面时会暂时只显示页码。

已解码页面、JPEG 压缩副本和网格缩略图的预算分别为 44、72 和 8 MiB。以上属于缓存预算，不含正文、可见网格、临时画布和 PDF.js 自身的内存开销。

## 更新下载包

1. 核对 [扩展版本](../extension/manifest.json)，构建并测试两个版本。
2. 将 `plugin/` 和 `dist/` 分别打成 ZIP，各自保留最外层文件夹。放入 `releases/`，命名为 `SkyPDF-Chrome-版本号.zip` 和 `SkyPDF-Web-版本号.zip`。保留旧包，方便用户回退。
3. 更新 [SHA256SUMS](../releases/SHA256SUMS)、首页下载链接和版本说明。界面改动后运行 `npm run screenshots`，检查截图中的文本、图表和标签。

在 Linux 中可以进入 `releases/` 运行 `sha256sum -c SHA256SUMS`。在 PowerShell 中使用 `Get-FileHash -Algorithm SHA256 文件名.zip` 与清单比对。
