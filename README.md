<div align="center">

<h1>PaperLens</h1>

<p><strong>把「精读一篇论文」做到极致的本地工作台：<br />排版保留的左右对照 PDF · 原生批注回写导出 · 100% 本地优先</strong></p>

<p>
  <a href="./README.md"><b>简体中文</b></a> ·
  <a href="./README_EN.md">English</a> ·
  <a href="#-为什么选-paperlens">为什么选它</a> ·
  <a href="#-30-秒启动">30 秒启动</a> ·
  <a href="#-核心工作流">核心工作流</a> ·
  <a href="https://github.com/Miya555orz/PaperLens/discussions">社区讨论</a>
</p>

<p>
  <a href="https://github.com/Miya555orz/PaperLens/actions/workflows/ci.yml"><img src="https://github.com/Miya555orz/PaperLens/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-0f766e.svg" alt="License: MIT" /></a>
  <img src="https://img.shields.io/badge/Local--First-100%25%20Private-14b8a6" alt="Local-First" />
  <img src="https://img.shields.io/badge/Python-3.10%2B-3776AB?logo=python&logoColor=white" alt="Python" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=111" alt="React 19" />
  <img src="https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white" alt="Docker Compose" />
</p>

<br />

<img src="docs/assets/hero-dark.png" alt="PaperLens 深色精读工作台：原版 PDF 核心句高亮、双语导图与右侧批注卡片" width="100%" />

<p><sub>深空暗色工作台 · 左栏双语逻辑导图 · 中栏原版/对照 PDF · 右栏 AI 核心句译文/高亮原因与个人批注卡片</sub></p>

</div>

---

## 🎯 为什么选 PaperLens？

市面上读论文的单点工具很多，但**精读一篇英文顶会论文**时，你往往不得不在四五个软件之间来回切：
- 用**浏览器翻译插件**看双语，换设备/离线就失效，导出带排版对照 PDF 往往要付费加水印；
- 用 **Zotero / 传统阅读器**做批注，没有排版保留的本地对照翻译，图表公式还要上下疯狂翻页；
- 用**在线 PDF Copilot**，未发表的投稿论文或实验室内部 PDF 不敢往云端传。

**PaperLens 只死磕一个最锋利的差异化锚点**：

> **排版保留的本地对照 PDF + 原生批注回写导出 + 数据完全留在本地**

| 核心痛点 | 浏览器翻译插件<br><sub>(沉浸式翻译 / 知云)</sub> | 传统文献阅读器<br><sub>(Zotero / MarginNote)</sub> | 在线 PDF AI<br><sub>(ChatPDF 等 SaaS)</sub> | **PaperLens** |
| :--- | :---: | :---: | :---: | :---: |
| **左原 PDF + 右排版保留译文 PDF（护图/护公式/护三线表）** | 部分需付费 | ❌ | ❌ | **✅ 矢量级保留，7 语种任选** |
| **一键导出「左右对照 PDF」与「带原生批注 PDF」**<sub>（直入 GoodNotes/Notability）</sub> | 水印/限额 | 仅原版批注 | ❌ | **✅ 零水印原生 PDF 回写 + 中文附录** |
| **100% 本地优先，论文与笔记永不上传第三方平台** | 依赖插件云端 | ✅ | ❌ 需上传云端 | **✅ 本地磁盘 / Docker 自托管** |
| **无 API Key 时离线可用（阅读 / 批注 / 导图 / BM25 问答）** | ❌ | ✅ | ❌ | **✅ 全链路离线降级** |
| **零月费订阅，自带任意 OpenAI 兼容 Key（几分钱翻一篇）** | 会员订阅 | 买断/订阅 | 会员订阅 | **✅ MIT 开源免费** |

---

## 🔥 核心工作流：把精读一篇论文做到极致

### 1. 左原 PDF · 右排版保留译文 PDF（护图 · 护公式 · 护三线表）
- 点击顶部 **`对照 PDF`**，自动隐藏左右侧栏进入全宽双栏模式，**逐页严格对齐**。
- 底层基于 PyMuPDF 自动识别并保护 **图像、矢量架构图、LaTeX 数学字体公式与学术三线表（booktabs）**，只对正文段落执行无损文字层擦除（`PDF_REDACT_IMAGE_NONE + PDF_REDACT_LINE_ART_NONE`）并通过 `insert_htmlbox` 严控双栏边界写入译文，**生成真正可选中复制的矢量译文 PDF**。
- 支持 **简体中文 / English / 日本語 / 한국어 / Français / Deutsch / Español** 7 种语言任选，按页磁盘缓存，重复打开零开销。
- 一键导出 **`导出左右对照 PDF`**（2-up 横版左原右译 + 原生批注回写，直接丢进 iPad GoodNotes / Notability 精读）或 **`导出译文 PDF`**。

### 2. Zotero 级原版 PDF 批注与原生 PDF 回写导出
- 在原版 PDF 上直接**划词 4 色高亮**、**划词即译并入卡**，或点 **`框选批注`** 框选图表与公式区域。
- **AI 自动高亮核心句**：原版 PDF 青色标出关键论点句，点击高亮或 **`↓ 下一处核心句`**，右侧自动定位对应的 **`✨ AI 核心句`** 卡片，直接给出 **原文 + 学术中文译文 + 高亮原因**，一键 **`转为我的批注`**。
- **`导出带批注原 PDF`** 会保留原版页面、写入可点击的原生高亮和区域批注，并附上自动分页的中文导读与批注汇总附录；同时支持 Obsidian 友好的 **`导出 Markdown`**。

<div align="center">
  <img src="docs/assets/guide-light.png" alt="PaperLens 浅色模式：AI 中文导读摘要与 Figure 1 固定对照" width="100%" />
  <p><sub>浅色精读模式 · 顶部 AI 中文导读摘要（核心结论 / 背景痛点 / 核心方法 / 实验结论）与右栏图表固定对照</sub></p>
</div>

---

## 🧩 围绕精读的延伸能力（按需使用，不打扰主线）

<details>
<summary><b>展开查看全部延伸工作流（双语导图 · 图表对照 · 跨文献检索 · Zotero / BibTeX · MinerU）</b></summary>

- **双语交互式逻辑导图**：自动生成五段式科研逻辑树，支持拖拽平移、滚轮缩放、`双语 / 原文 / 中文` 一键切换与点击跳转章节。
- **图表与公式固定对照**：悬停或点击正文 `Fig. / Table / Eq.` 引用，右栏即时固定显示高清裁剪原图与图注，无需反复翻页。
- **离线精读卡与 BM25 原文溯源问答**：无 API 密钥时也支持英文词元 + 中文双字 BM25 跨段检索并定位原文。
- **多论文标签库与跨文献语义检索**：在顶栏 **`文献库管理`** 中给论文打标签、编辑书目元信息，支持跨全库论文的离线 BM25 / AI 跨语种语义检索与一键跳页。
- **Zotero / BibTeX 双向同步**：支持单篇/全库 `.bib` 导出与导入，以及 Zotero Web API v3 双向同步（标签、元信息、PaperLens 精读笔记子条目与 arXiv 候选导入）。
- **arXiv 直连 & MinerU 精度升级**：输入 arXiv 编号（如 `1706.03762`）直接拉取；扫描件或复杂版式可用本地/云端 MinerU 重解析并启用 KaTeX 公式渲染。

</details>

---

## 🚀 30 秒启动

### 方式一：Windows 一键启动（最简单）
需要 Python `3.10+` 与 Node.js `20.19+` / `22.12+`：
```powershell
git clone https://github.com/Miya555orz/PaperLens.git
cd PaperLens
.\start.bat
```
首次运行自动安装依赖并打开 **`http://127.0.0.1:5173/`**。

### 方式二：Docker Compose 一键部署（Linux / macOS / 服务器推荐）
```bash
git clone https://github.com/Miya555orz/PaperLens.git
cd PaperLens
docker compose up -d --build
```
启动后直接访问 **`http://localhost:8000`**（内置前端静态资源、后端 API 与 `fonts-noto-cjk` 中日韩字体，文献与缓存持久化在 `./data`；可选复制 `.env.example` 为 `.env` 注入默认密钥）。

### 方式三：手动启动开发模式（macOS / Linux / Windows）
```bash
# 1. 后端（FastAPI，端口 8000）
python -m venv .venv
source .venv/bin/activate        # Windows: .\.venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt
uvicorn backend.main:app --host 127.0.0.1 --port 8000

# 2. 前端（React + Vite，端口 5173）
cd frontend && npm ci && npm run dev
```

### 配置 AI 接口（可选）
点右上角 **⚙️ 设置**，一键选择 **DeepSeek / 通义千问 Qwen / 硅基流动 / OpenAI** 或任意 OpenAI 兼容接口（含本地 Ollama/vLLM），点击 **「测试连接」** 即可。密钥仅保存在当前浏览器 `localStorage`，不经过任何第三方中转。

---

## 🏗 架构与验证

```mermaid
flowchart LR
  PDF["Local PDF / arXiv / MinerU"] --> Engine["PyMuPDF Layout Engine\n(Protect Figures · Equations · 3-Line Tables)"]
  Engine --> Cache["Local Workspace (data/papers/<id>)\nJSON · Crops · Bilingual PDF Cache"]
  Cache --> Reader["React 19 Spatial Workbench\nOriginal PDF · Split PDF · Annotations · Mindmap"]
  Engine -. "Optional OpenAI-Compatible API" .-> LLM["DeepSeek / Qwen / OpenAI / Local LLM"]
  LLM -. "Translated Blocks · Guide · Key Ideas" .-> Cache
  Cache --> Out["Side-by-Side Bilingual PDF · Native Annotated PDF · Obsidian MD · BibTeX"]
```

项目包含 **20 项自动化后端测试**（覆盖双栏/公式/三线表保护、左右对照 PDF 与原生批注回写、arXiv 安全校验、CJK BM25 检索与 Zotero/BibTeX 同步）与 GitHub Actions 自动 CI：

```bash
python -m pytest -v
cd frontend && npm run build && npm run build:demo
```

---

## 🤝 社区与贡献者 · Community & Contributors

我们非常欢迎你的参与——**哪怕只是在 Issue 里丢一篇「排版翻车了」的双栏 PDF，或提一个改进建议，都是对 PaperLens 极有价值的贡献！**

- 💬 **交流反馈与需求投票**：前往 [GitHub Discussions](https://github.com/Miya555orz/PaperLens/discussions)（也欢迎在这里分享你的难解析 PDF 样例）
- 🐛 **提交 Bug 或功能建议**：打开 [Issues](https://github.com/Miya555orz/PaperLens/issues)
- 🛠 **参与代码贡献**：阅读 [CONTRIBUTING.md](./CONTRIBUTING.md)

<a href="https://github.com/Miya555orz/PaperLens/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=Miya555orz/PaperLens" alt="PaperLens Contributors" />
</a>

---

## 📄 License

[MIT License](./LICENSE) © 2026 [Miya555orz](https://github.com/Miya555orz)

<div align="center">
  <br />
  如果 <strong>PaperLens</strong> 让你读英文论文少翻了一半页、批注能直接带走，欢迎点个 ⭐ <strong>Star</strong>！
</div>
