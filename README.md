# PaperLens 3.1

PaperLens 是本地优先的中英文学术 PDF 阅读工作台。原版与精排阅读、可拖拽逻辑导图、图表对照、段落翻译、原文溯源问答和 Obsidian 笔记在同一窗口联动。

PaperLens is a local-first academic PDF workbench for Chinese and English papers. It links the original PDF and reflowed text with a draggable logic map, an asset inspector, grounded Q&A, and Obsidian notes.

<!-- Demo GIF placeholder: ![PaperLens walkthrough](docs/demo.gif) -->

## 快速启动 · Quick Start

**Windows**（Python 3.10+，Node.js 20.19+ 或 22.12+）

双击 `start.bat`。首次运行会安装依赖，随后打开 [PaperLens](http://127.0.0.1:5173/)。关闭两个终端窗口可停止服务。

Double-click `start.bat`. The first run installs dependencies and opens PaperLens in your browser. Close both server windows to stop the app.

也可以从 PaperLens 目录打开两个 PowerShell 终端。 / To start manually, use two PowerShell terminals from the PaperLens folder.

**后端 · Backend**

```powershell
py -3 -m venv .venv
& .\.venv\Scripts\python.exe -m pip install -r .\backend\requirements.txt
& .\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

**前端 · Frontend**

```powershell
Set-Location frontend
npm.cmd ci
npm.cmd run dev
```

Vite proxies `/api` and `/static` to FastAPI on port 8000. The synthetic sample is seeded on first startup. Run `& .\.venv\Scripts\python.exe scripts\reparse_cache.py` with the backend stopped to migrate v1 PDF caches. It keeps the original PDFs and notes, rebuilds their offline maps, and retains the old metadata as `paper.v1.json`.

Vite 将 `/api` 和 `/static` 代理到 8000 端口。首次启动会加入示例论文。升级旧缓存时，可在后端停止后运行上述脚本。脚本保留 PDF、笔记和旧版元数据，并重建离线导图。

## 功能 · Features

| 功能 / Feature | 本地服务 / Local app | 静态演示 / Static demo |
| --- | --- | --- |
| 原版 PDF、对照翻译 PDF、精排阅读、目录、可拖拽导图 / PDF, split bilingual PDF, reflow, outline, draggable mindmap | ✓ | 原版/精排/导图 / PDF, reflow, map |
| 图表和公式联动、页内跳转 / Figures, tables, formulas, page jumps | ✓ | ✓ |
| 一页精读、原文证据问答 / Digest, source-grounded Q&A | 离线提取或可选 AI / Offline extracts or optional AI | 预生成摘要与浏览器检索 / Prebuilt digests, browser search |
| 双语与划词工具 / Bilingual and selection tools | 使用可选 AI 接口；摘录可离线 / Optional AI; offline quotes | 已缓存翻译与摘录 / Cached translations and quotes |
| 导入 PDF、MinerU、arXiv / Imports | ✓ | — |
| 中文导读、双语逻辑导图 / Chinese reading guide and bilingual logic map | 导入和打开时后台生成 / Generated in the background on import and open | 已缓存内容与离线摘录 / Cached content and offline extracts |
| 原版 PDF 核心句高亮（含译文与高亮原因卡片） / Key ideas on original PDF with translation & reason cards | 优先使用 AI，支持离线定位 / AI-assisted with offline matching | 预生成 / Prebuilt |
| 彩色批注、英译中、带批注 PDF 与译文 PDF 导出 / Annotation cards, translation, annotated & translated PDF export | ✓ | 本地批注与手填译文 / Local cards and manual translations |
| 笔记与 Markdown 导出 / Notes and Markdown | 磁盘缓存 / Disk cache | 浏览器存储 / Browser storage |

- **原版 PDF / Original PDF** — 上传 PDF 后默认打开原版，PDF.js 按需渲染高清画布和可选中的原文文字层。使用页首图表按钮或右栏的「查看 PDF 原页」联动定位。 Original pages open by default with a lazy-rendered HiDPI canvas and selectable text. Use a page's anchor pills or the Inspector's original-page action to navigate.
- **对照 PDF / Split Bilingual PDF** — 左侧保持可划词、可批注的原版 PDF，右侧按页实时生成**保留图表与原始排版**的译文 PDF（支持 简体中文 / English / 日本語 / 한국어 / Français / Deutsch / Español 任选），并支持全篇翻译与「导出译文 PDF」。 Side-by-side original PDF and layout-preserving translated PDF with selectable target language (ZH / EN / JA / KO / FR / DE / ES), per-page disk cache, and full translated PDF export.
- **精排 / Reflow** — 使用双语开关翻译当前章节，划词可解释术语、即时翻译或保存带页码的摘录。 Toggle bilingual mode for the current section. Text selection opens Explain, Translate, and Quote.
- **精读问答 / Digest & QA** — 摘要与检索结果携带原文定位。无 AI 密钥时返回 BM25 匹配段落。 Digest and question results link to their source paragraphs. BM25 evidence search works without credentials.
- **公式和其他排版 / Formulas and layout** — PyMuPDF 处理原版和常见版面。复杂版式或扫描件可用 MinerU 重解析，保留其公式的 LaTeX。 PyMuPDF handles standard layouts. Use MinerU for challenging or scanned PDFs and KaTeX rendering of extracted display formulas.

## 中文导读与核心句 · Reading guide and key ideas

配置 AI 后，导入或打开论文会自动生成并缓存中文导读，为现有逻辑导图补充逐节点中文译文。导读卡位于原版与精排顶部，可以收起或重新生成。Markdown 和带批注 PDF 附录会包含导读内容。原版 PDF 用青绿色标出能在原页文字层核对的核心句。点击工具栏的高亮按钮可切换显示，点击相邻的向下箭头可跳到下一处。离线时也可定位原文中的候选句。

With an AI key configured, importing or opening a paper starts a cached Chinese reading guide and adds Chinese translations below the original mindmap labels. The collapsible guide appears in both reading modes and in the Markdown and annotated PDF exports. Teal marks identify key sentences matched to the original PDF text. The PDF toolbar lets you toggle the marks and jump between them. Extractive highlights also work offline.

## 批注工作流 · Annotation studio

在原版 PDF 或精排正文中划词，点色点即可保存高亮。也可选择「英译中」，在浮层里查看译文并存入批注。原版 PDF 工具栏的「框选批注」可标记图表和公式。点击页面高亮可跳到右侧卡片，在卡片上直接添加笔记。精排顶部的「纯文本字体」可切换预设或输入已安装的本机字体，选择会在刷新后保留。

Select text on an original PDF page or in Reflow, then select a color to save a highlight. Translate into Chinese and save from the same bubble. Use **Area Select** for figures and formulas. Select a highlight to open its card and edit its note in place. The Reflow toolbar's **Reading Font** menu supports presets and installed font names and remembers your choice.

「导出带批注原 PDF」会保留原版页面，写入可点击的原生高亮和便签，并附上中英文批注与笔记汇总。Markdown 导出也包含批注与翻译。自动翻译使用 AI 设置中的兼容接口。静态演示把批注和笔记保存在浏览器中，并支持 Markdown 导出。

**Export Annotated PDF** adds native highlights and sticky notes to a copy of the original PDF and appends the bilingual annotation and notes summary. Markdown export includes the same annotation content. Automatic translation uses the configured AI provider. The static demo uses page images, supports area highlights and Reflow annotations, and stores cards and notes in the browser.

## 架构 · Architecture

```mermaid
flowchart LR
  S["PDF · arXiv · MinerU"] --> P["PyMuPDF / MinerU extraction"]
  P --> C["Local paper JSON · crops · page images"]
  C --> R["React reader · Markmap · Inspector"]
  C --> Q["BM25 evidence and extractive digest"]
  Q --> R
  Q -. optional .-> A["OpenAI-compatible API"]
  A -. grounded answer .-> R
  C --> D["Portable static demo"]
```

## 可选服务 · Optional services

在设置面板填写 OpenAI 兼容接口的地址、密钥和模型，或设置 PowerShell 环境变量 `LLM_BASE_URL`、`LLM_API_KEY`、`LLM_MODEL`。可选择服务商预设、测试连接并查看错误。点击「保存配置」后，地址、模型和密钥会保存在当前浏览器。翻译、术语解释及 AI 摘要和问答在请求时发送有关片段。无密钥时可使用精排、离线导图、提取式精读和证据检索。

Choose a provider preset or enter the URL, key, and model in Settings. **Test Connection** checks the current values and shows provider errors. **Save Settings** stores the values in this browser. Environment defaults are also available through `LLM_BASE_URL`, `LLM_API_KEY`, and `LLM_MODEL`. A provider receives relevant excerpts for translations, explanations, and AI-assisted digest or Q&A requests. The offline reader, mindmap, extractive digest, and evidence search require no key.

MinerU 设置支持 PATH 上的 `mineru -p … -o …`，以及云服务 Token（可用 `MINERU_API_TOKEN`）。选择云模式会向 MinerU 发送当前 PDF。成功后使用兼容的 `*_content_list.json` 与图像，不改变原始 PDF 和笔记。 [MinerU API](https://mineru.net/doc/docs/index_en/)

MinerU supports a local `mineru -p … -o …` CLI or a cloud token (`MINERU_API_TOKEN`). Cloud mode uploads the selected PDF. A successful upgrade imports a compatible content list and images while preserving the original PDF and notes. [MinerU API](https://mineru.net/doc/docs/index_en/)

## 静态演示 · Static demo

在 `frontend` 中运行 `npm.cmd run build:demo`。脚本将缓存的文献和页面图像复制到 `public/demo/`，构建产物在 `dist-demo/`。可用任意静态 HTTP 服务器打开，包括子路径。通过 `PAPERLENS_DEMO_IDS` 指定逗号分隔的文献 ID，例如 `paperlens-demo`。准备共享构建产物前，请确认其中的 PDF 内容可分享。

Run `npm.cmd run build:demo` in `frontend`. The builder writes cached paper content and page images to `public/demo/` and creates the portable site in `dist-demo/`. Serve that folder over HTTP. Set `PAPERLENS_DEMO_IDS` to a comma-separated allowlist, such as `paperlens-demo`. The export omits personal notes but includes the selected papers' content and rendered pages.

## 验证 · Verification

```powershell
& .\.venv\Scripts\python.exe -m pytest -v
Set-Location frontend
cmd /c npm run build
cmd /c npm run build:demo
```

本地缓存默认位于 `data/papers/<paper_id>/`。使用 `PAPERLENS_DATA_DIR` 可指定其他位置。API 文档位于 [FastAPI Docs](http://127.0.0.1:8000/docs)。

The default cache is `data/papers/<paper_id>/`. Set `PAPERLENS_DATA_DIR` to override it. [FastAPI Docs](http://127.0.0.1:8000/docs)
