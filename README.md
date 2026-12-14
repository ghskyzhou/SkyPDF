<p align="center">
  <img src="src/assets/logo.svg" width="68" alt="">
</p>

<h1 align="center">SkyPDF</h1>

<p align="center"><strong>给几百页的教材加一条可以翻阅的书脊。</strong></p>

<p align="center">
  <a href="https://github.com/ghskyzhou/SkyPDF/raw/HEAD/releases/SkyPDF-Chrome-1.0.1.zip">下载 Chrome 扩展</a> ·
  <a href="https://github.com/ghskyzhou/SkyPDF/raw/HEAD/releases/SkyPDF-Web-1.0.1.zip">下载网页版</a> ·
  <a href="#安装与下载">安装与下载</a> ·
  <a href="#快捷键">快捷键</a> ·
  <a href="docs/development.md">开发指南</a>
</p>

读到一道例题，想回头看一眼定义，又不想丢掉当前页？把鼠标移到右侧书脊，沿刻度翻看整本书。移开就能继续读，点一下才跳转。

![SkyPDF 双页阅读，正文停在第 9 页，右侧书脊展开章节和彩色标签，同时预览第 25 页的生成树示意图](docs/images/book-map.png)

*正文停在第 9 页的最短路径，鼠标正在预览第 25 页的生成树。橙色引线始终标着阅读位置。*

## 安装与下载

两个版本共用同一个阅读器，基于 [PDF.js](https://github.com/mozilla/pdf.js) 构建，无需账号或后端服务。日常在 Chrome 中直接打开教材，推荐安装扩展。只想拖入本地文件，或想自己搭建阅读站点，可以使用网页版。

| 版本 | 下载 | 适用场景 |
| --- | --- | --- |
| **Chrome 扩展 1.0.1 · 推荐** | [下载 ZIP](https://github.com/ghskyzhou/SkyPDF/raw/HEAD/releases/SkyPDF-Chrome-1.0.1.zip) | 支持全文搜索、下载和打印原始 PDF，修复部分 Chrome 版本的数学符号与连字缺失问题 |
| Chrome 扩展 1.0.0 · 历史版 | [下载 ZIP](https://github.com/ghskyzhou/SkyPDF/raw/HEAD/releases/SkyPDF-Chrome-1.0.0.zip) | 保留书脊预览、阅读记忆和彩色标签，未包含新版搜索和字体修复 |
| **网页版 1.0.1** | [下载静态站点 ZIP](https://github.com/ghskyzhou/SkyPDF/raw/HEAD/releases/SkyPDF-Web-1.0.1.zip) | 在本机运行或部署到静态网站，手动选择或拖入 PDF |

已下载整个仓库？安装包都在 [releases/](releases/)，可直接取用或[核对 SHA-256](releases/SHA256SUMS)。Windows 和 Linux 使用同一份 Chrome 扩展。

### Chrome 扩展

1. 使用 Chrome 128 或更高版本。解压扩展 ZIP，把里面的 `plugin` 文件夹放在固定位置。
2. 打开 `chrome://extensions/`，开启右上角的**开发者模式**。
3. 点击**加载已解压的扩展程序**，选择直接包含 `manifest.json` 的 `plugin` 文件夹。
4. 要让 SkyPDF 自动打开本地文件，在扩展的**详细信息**中开启**允许访问文件网址**。再把一个 PDF 拖进 Chrome 标签页试试。

点击工具栏里的 SkyPDF 图标也可以手动选文件。扩展会尝试接管直接打开的在线 PDF 链接，网页内嵌的阅读器和服务器指定为附件的下载仍保留原行为。

**升级时**请保留原来的安装路径，用新包中的 `plugin` 内容覆盖旧文件，在扩展管理页点击重新加载，再刷新已打开的 PDF。不要先卸载扩展，以免丢失本地记录。

### 网页版

解压网页版 ZIP，把 `dist/` 里的全部内容上传到静态网站即可。要在本机试用，安装 Python 3 后，在解压出的 `dist/` 所在目录运行以下命令。

```sh
python -m http.server 8080 --bind 127.0.0.1 --directory dist
```

打开 [http://127.0.0.1:8080](http://127.0.0.1:8080)，拖入 PDF 或按 **Ctrl + O**。部分系统的命令是 `python3`。请通过 HTTP 服务打开，直接双击 `index.html` 可能导致浏览器拦截脚本。

## 怎么翻一本教材

### 记得大概位置，就沿右侧书脊找

- **悬停预览**。每条刻度对应一页。靠近右侧时展开章名，指到小节刻度时才显示对应小标题。没有内置目录的扫描件仍然可以逐页翻看。
- **微调页码**。鼠标在书脊上滚动可前后翻阅，按住 **Shift** 每次跨 10 页。按住 **Alt** 或直接拖动可以避开章节吸附。
- **跳过去，再回来**。单击目标刻度或拖动后松开即可跳转。按 **Esc** 先退出正在进行的预览或搜索，回到普通阅读后再按 **Esc** 可撤销最近一次跳转。

### 记得一张图，就按 M 看全书

全书俯瞰把页面排成缩略图网格，保留页码、章节标题和书签。找到熟悉的图表或公式版式，点击即可跳转。按 **M** 或 **Esc** 可回到原来的阅读位置。

![全书俯瞰展示封面、图解、矩阵和习题页，橙色边框标出当前页](docs/images/overview.png)

### 记得关键词，就按 Ctrl + F

搜索覆盖整份 PDF 的文本。正文中黄色表示匹配项，橙色表示当前选中项。右侧的**亮黄色横线**显示命中页的分布，点击横线跳到该页第一处匹配，再按 **Enter** 逐个查看。

![双页模式下搜索 A path，正文高亮匹配内容，最右侧黄色刻度显示全书命中分布](docs/images/search.png)

纯图片扫描件需要先经过 OCR 才能搜索。SkyPDF 不会自动对页面做文字识别。

### 把重要的地方留给下次

- **书签**用于标记整页。按 **B** 添加或取消，书脊和全书俯瞰都会标出位置。
- **标签**可以定位到具体的定义、证明或公式。右键点击正文，选择“在此处添加标签”，写下内容并选颜色。拖动可调整位置，点击可编辑或删除。展开书脊后直接点标签文字就能回到原处。
- **阅读记忆**会保存页码、缩放、滚动位置和阅读模式。用同一浏览器配置重新打开同一份 PDF 时，阅读器会尝试恢复上次的状态。

## 快捷键

| 操作 | 快捷键 |
| --- | --- |
| 打开本地 PDF | **Ctrl + O** |
| 上一页 / 下一页 | **←** / **→** |
| 输入 PDF 页码并跳转 | **G**，输入页码后按 **Enter** |
| 放大 / 缩小 | **Ctrl + 加号** / **Ctrl + 减号**，或 **Ctrl + 滚轮** |
| 全书俯瞰 | **M** |
| 添加或取消当前页书签 | **B** |
| 全文搜索 | **Ctrl + F** |
| 下一处 / 上一处匹配 | **Enter** / **Shift + Enter** |
| 关闭当前浮层、取消探索或撤销跳转 | **Esc** |
| 下载 / 打印原始 PDF | **Ctrl + S** / **Ctrl + P** |
| 查看快捷键 | **?** |

右上角可以切换**连续、单页、双页**和 **Original、Yellow、Dark** 三种配色。单页和双页模式下，滚轮可翻页，放大后会先滚动页内内容。配色也会影响插图，核对原图时建议切回 Original。

## 隐私与权限

本地 PDF 在浏览器中处理，不会上传到 SkyPDF 服务器。扩展请求文件和网站访问权限，用于识别直接打开的 PDF，并从原地址读取在线文档。若网站使用一次性链接或限制来源，可以先下载到本地再打开。

书签、标签和阅读进度保存在浏览器的本地存储中，按文档指纹区分。网页版和扩展版各自保存记录，不会跨设备同步。更换网页版域名或端口、更换扩展路径、清除站点数据或卸载扩展，都可能使原记录不可用。**标签和阅读配色不会写入下载或打印的 PDF。**

## 开发

使用 Node.js 22.13 或更新版本，在项目根目录运行以下命令。

```sh
npm ci
npm run dev
```

`npm run build` 生成网页版 `dist/`，`npm run plugin` 生成可直接加载的 Chrome 扩展 `plugin/`。项目结构、测试命令、展示图生成方式和字体兼容性说明见[开发指南](docs/development.md)。

SkyPDF 使用 [PDF.js](https://github.com/mozilla/pdf.js) 渲染文档、[Lucide](https://lucide.dev/) 提供图标，阅读器的简洁界面参考了 [Doqment](https://github.com/shivaprsd/doqment)。展示图来自项目自制的图论示例文档。
