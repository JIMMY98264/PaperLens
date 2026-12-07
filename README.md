<div align="center">

<h1>PaperLens</h1>

<p><strong>本地优先的科研论文精读工作台 — 原版与多语种排版保留对照 PDF、双语逻辑导图、AI 核心句解析、图表公式固定对照与 Zotero 级批注导出</strong></p>

<p>
  <a href="./README.md"><b>简体中文</b></a> ·
  <a href="./README_EN.md">English</a> ·
  <a href="#-快速开始">快速开始</a> ·
  <a href="#-核心亮点">核心亮点</a> ·
  <a href="#-系统架构">系统架构</a> ·
  <a href="./CHANGELOG.md">更新日志</a>
</p>

<p>
  <a href="https://github.com/Miya555orz/PaperLens/actions/workflows/ci.yml"><img src="https://github.com/Miya555orz/PaperLens/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-0f766e.svg" alt="License: MIT" /></a>
  <img src="https://img.shields.io/badge/Python-3.10%2B-3776AB?logo=python&logoColor=white" alt="Python 3.10+" />
  <img src="https://img.shields.io/badge/FastAPI-0.115%2B-009688?logo=fastapi&logoColor=white" alt="FastAPI" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=111" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/PyMuPDF-Layout%20PDF-ef4444" alt="PyMuPDF" />
</p>

<br />

<img src="docs/assets/hero-dark.png" alt="PaperLens 深色工作台：双语逻辑导图、原版 PDF 核心句高亮与右侧 AI 解析批注卡片" width="100%" />

<p><sub>深空暗色工作台：左栏双语交互式导图 · 中栏原版 PDF 自动标出核心句 · 右栏 AI 核心句译文/高亮原因与个人批注卡片联动</sub></p>

</div>

---

## 为什么做 PaperLens？

读顶会英文论文时，常见痛点往往是割裂的：
- **频繁上下翻页**：正文读到 `see Fig. 1 / Table 2 / Eq. (3)`，来回滚动瞬间打断思路；
- **翻译破坏排版**：整段丢进网页翻译，公式、图表和双栏结构全碎；
- **划完重点忘了为什么划**：读完 15 页只剩满屏黄线，既没有中文导读，也导不出带原生批注的 PDF；
- **隐私与依赖**：很多在线工具要求把未发表论文上传到云端服务器。

**PaperLens** 把这些能力整合进一个 **100% 本地优先（Local-first）** 的单窗口三栏工作台：所有文献、缓存与批注都保存在你的本地磁盘，无 API 密钥时离线可用，接入任意 OpenAI 兼容接口（DeepSeek / 通义千问 / 硅基流动 / OpenAI / 本地模型）后即刻解锁完整 AI 精读体验。

<div align="center">
  <img src="docs/assets/guide-light.png" alt="PaperLens 浅色工作台：AI 中文导读摘要与 Figure 1 固定对照" width="100%" />
  <p><sub>清透浅色模式：开篇 AI 中文导读卡（核心结论 / 背景痛点 / 核心方法 / 实验结论）与右栏图表固定对照</sub></p>
</div>

---

## ✨ 核心亮点

### 1. 左原 PDF · 右译文 PDF（排版保留，7 种语言任选）
- 点击顶部 **`对照 PDF`**，自动展开全宽双栏同步阅读视图，**逐页严格对齐**。
- 后端基于 PyMuPDF 识别图像与矢量图块（保护架构图、实验曲线与表格边框），仅擦除正文文字层并自适应重排写入目标语言译文，生成**真正的矢量可选中译文 PDF**。
- 支持 **简体中文 / English / 日本語 / 한국어 / Français / Deutsch / Español** 任意切换，按页磁盘缓存，支持**全篇批量翻译**与一键 **`导出译文 PDF`**。

### 2. AI 自动高亮核心句 + 右侧译文/高亮原因卡片
- 打开论文即自动生成结构化 **AI 中文导读摘要**（核心结论、背景痛点、核心方法、实验结论）。
- 在原版 PDF 上以青绿色高亮标出最关键的核心论点句；点击页面高亮或工具栏 **`↓ 下一处核心句`**，右侧自动定位对应的 **`✨ AI 核心句`** 卡片，直接展示 **原文摘录 + 学术中文翻译 + 高亮原因**，并支持一键 **`转为我的批注`**。

### 3. 双语可拖拽逻辑导图（原文 / 中文 / 双语一键切换）
- 自动提取论文五段式科研逻辑脉络（Research Problem → Motivation & Gap → Core Method → Key Experiments → Limitations）。
- 原文节点下方附带逐节点中文对照，支持按住拖拽平移、滚轮缩放、全部展开/收起、**`双语 / 原文 / 中文`** 即时切换，以及点击节点跳转对应章节。

### 4. 图表与公式固定对照（告别来回翻页）
- 自动解析 `Figure / Table / Equation` 引用并裁剪高清图块（支持本地/云端 **MinerU** 精度升级与 **KaTeX** 公式渲染）。
- 悬停或点击正文引用，右侧「图表对照」立即固定显示对应原图与图注，支持放大预览、复制图注与回跳 PDF 原页。

### 5. Zotero 级原版 PDF 批注与导出
- 直接在原版 PDF 上**划词选色高亮**、**划词即译并存入批注**、或使用 **`框选批注`** 标记图表与公式区域。
- 右侧支持按标签/颜色筛选卡片、行内快速补充笔记、Markdown 自由笔记实时预览。
- 一键 **`导出带批注原 PDF`**（保留原版页面，写入可点击的原生 PDF 高亮/框选批注，并附上自动分页的中英文批注与导读汇总附录）或 **`导出 Markdown`**（Obsidian 友好）。

### 6. 本地离线可用 + arXiv 直连 + 静态演示导出
- 支持直接拖入本地 PDF、输入 **arXiv 编号或链接**（如 `1706.03762`）一键导入、或导入 MinerU 目录。
- 内置中英文双字 + 英文词元 **BM25 原文溯源问答**与离线导图/摘要，无 API 密钥也能完整阅读与批注。
- 支持 `npm run build:demo` 生成零后端的便携静态演示站点（`dist-demo/`）。

---

## 📊 功能一览

| 模块 | 核心能力 | 离线可用 | 接入 AI 后增强 |
| :--- | :--- | :---: | :--- |
| **原版 PDF 阅读** | PDF.js 高清画布 + 文字层选择 + 划词 4 色高亮 + 区域框选 | ✅ | 划词即译、核心句自动定位 |
| **对照翻译 PDF** | 左侧原版 PDF + 右侧排版保留译文 PDF（7 种语言）+ 导出 | 缓存可离线 | 按页/全篇实时生成并缓存 |
| **精排阅读模式** | 干净文本流 + 自定义本机字体 + 划词工具 | ✅ | 整节双语对照、术语上下文解释 |
| **逻辑导图** | 可拖拽缩放 Markmap + 章节联动 | ✅ 离线结构 | AI 语义级导图 + 逐节点中英双语 |
| **导读与核心句** | PDF 核心句定位 + 卡片联动 | ✅ 提取式 | AI 中文导读卡 + 每句译文与高亮原因 |
| **图表与精读问答** | 图表公式裁剪对照 + BM25 证据检索 | ✅ | 基于原文证据的 AI 溯源回答 |
| **导出与集成** | 带原生批注的 PDF / 译文 PDF / Obsidian MD / BibTeX / Zotero 双向同步 | ✅ | 自动附带 AI 导读与中文译文汇总 |
| **文献库与检索** | 多论文标签管理 + 跨文献语义/BM25 检索 + Docker Compose 部署 | ✅ | 跨语言语义扩展、重排与跨论文综述 |

---

## 🚀 快速开始

### 环境要求
- **Python** `3.10+`
- **Node.js** `20.19+` 或 `22.12+`

### 方式一：Windows 一键启动（推荐）
```powershell
git clone https://github.com/Miya555orz/PaperLens.git
cd PaperLens
.\start.bat
```
首次运行会自动创建 `.venv`、安装前后端依赖，并自动在浏览器打开 **`http://127.0.0.1:5173/`**。

### 方式二：Docker Compose 一键部署（推荐服务器 / 跨平台）
```bash
git clone https://github.com/Miya555orz/PaperLens.git
cd PaperLens
docker compose up -d --build
```
启动后直接访问 **`http://localhost:8000`**（内置前端静态资源、后端 API、CJK 字体，所有文献与缓存自动持久化在 `./data` 目录；可选复制 `.env.example` 为 `.env` 注入默认密钥）。

### 方式三：跨平台手动启动（Windows / macOS / Linux）

**1. 启动后端（FastAPI + PyMuPDF，端口 `8000`）**
```bash
python -m venv .venv

# Windows PowerShell
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000

# macOS / Linux
source .venv/bin/activate
pip install -r backend/requirements.txt
uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

**2. 启动前端（React + Vite，端口 `5173`）**
```bash
cd frontend
npm ci
npm run dev
```

打开 **`http://127.0.0.1:5173/`** 即可使用（首次启动会自动生成内置示例文献）。

---

## ⚙️ 配置 AI 接口与 MinerU（可选）

点击右上角 **设置（⚙️）**，可一键套用服务商预设并点击 **「测试连接」**：

| 预设服务商 | Base URL | 推荐模型示例 |
| :--- | :--- | :--- |
| **DeepSeek** | `https://api.deepseek.com/v1` | `deepseek-chat` |
| **通义千问 Qwen** | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-plus` |
| **硅基流动 SiliconFlow** | `https://api.siliconflow.cn/v1` | `Qwen/Qwen2.5-72B-Instruct` |
| **OpenAI / 任意兼容接口** | `https://api.openai.com/v1` | `gpt-4o-mini` |

> **安全说明**：API Key 仅保存在你的当前浏览器 `localStorage`（也可通过环境变量 `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL` 注入），PaperLens 不会将密钥或论文上传至任何第三方中转服务器。

复杂多栏公式或扫描版 PDF 可在设置中开启 **MinerU 精度升级**（支持本地 `mineru` CLI 或云端 `MINERU_API_TOKEN`）。

---

## 🏗 系统架构

```mermaid
flowchart LR
  Input["PDF / arXiv / MinerU"] --> Parser["PyMuPDF & MinerU Parser"]
  Parser --> Store["Local Workspace (data/papers/<id>)\nJSON · Crops · Translated PDF Cache"]
  Store --> UI["React 19 + TypeScript Spatial UI\nPDF.js · Markmap · KaTeX · Notes"]
  Store --> Search["Offline BM25 Retrieval\n(EN Tokens + CJK Bigrams)"]
  Search --> UI
  Store --> Translator["Layout-Preserving PDF Translator\n(Text-only Redaction + insert_htmlbox)"]
  Translator -. "OpenAI-Compatible API" .-> LLM["DeepSeek / Qwen / OpenAI / Local LLM"]
  LLM -. "Summary · Bilingual Map · Ideas · QA" .-> UI
  Store --> Export["Native Annotated PDF · Translated PDF · Obsidian MD"]
```

---

## 🧪 测试与开发

项目内置 **17 项自动化后端测试**（覆盖双栏去连字符解析、中文封面/原生表格、arXiv 安全校验、CJK BM25 检索、批注与原生 PDF 导出、导读核心句缓存、双语导图、多语种排版保留 PDF 翻译与导出）与 GitHub Actions CI：

```bash
# 运行全部后端测试
python -m pytest -v

# 前端类型检查、常规构建与静态演示构建
cd frontend
npm run build
npm run build:demo
```

欢迎阅读 [CONTRIBUTING.md](./CONTRIBUTING.md) 参与开发或提交 Issue。

---

## 🗺 路线图 · Roadmap

- [x] 原版 PDF 划词 4 色高亮、区域框选与带批注原 PDF 导出
- [x] AI 中文导读摘要、双语逻辑导图与核心句译文/高亮原因联动卡片
- [x] 左侧原 PDF + 右侧任意语言排版保留译文 PDF 与导出
- [x] 多论文文献库标签管理与跨文献语义检索
- [x] Docker Compose 一键部署镜像
- [x] Zotero / BibTeX 引用导出与双向同步

---

## 📄 开源协议与致谢

本项目基于 [MIT License](./LICENSE) 开源。

感谢以下优秀开源项目的支撑：[PyMuPDF](https://pymupdf.readthedocs.io/)、[PDF.js](https://mozilla.github.io/pdf.js/)、[Markmap](https://markmap.js.org/)、[FastAPI](https://fastapi.tiangolo.com/)、[KaTeX](https://katex.org/) 与 [MinerU](https://github.com/opendatalab/MinerU)。

<div align="center">
  <br />
  如果 <strong>PaperLens</strong> 帮你在读论文时省下了来回翻页的时间，欢迎点一个 ⭐ <strong>Star</strong> 支持！
</div>
