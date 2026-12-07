<div align="center">

<h1>PaperLens</h1>

<p><strong>A local-first bilingual academic PDF reading workbench — side-by-side layout-preserving translated PDFs, interactive bilingual mindmaps, AI key-idea cards, pinned figure/equation inspection, and Zotero-style native PDF annotations.</strong></p>

<p>
  <a href="./README.md">简体中文</a> ·
  <a href="./README_EN.md"><b>English</b></a> ·
  <a href="#-quick-start">Quick Start</a> ·
  <a href="#-key-features">Features</a> ·
  <a href="#-architecture">Architecture</a> ·
  <a href="./CHANGELOG.md">Changelog</a>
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

<img src="docs/assets/hero-dark.png" alt="PaperLens Dark Workspace: bilingual mindmap, original PDF with AI key-idea highlights, and synced annotation cards" width="100%" />

<p><sub>Dark Spatial Workspace: Interactive bilingual mindmap · Original PDF with teal AI key-idea highlights · Synced translation &amp; reason cards</sub></p>

</div>

---

## Why PaperLens?

Reading dense conference papers usually means juggling five disconnected tools:
- **Endless scrolling** back and forth whenever the text mentions `Fig. 1`, `Table 2`, or `Eq. (3)`.
- **Broken layouts** when copy-pasting multi-column PDFs into web translators — losing figures, tables, and equations.
- **Context-free highlights** where yellow underlines pile up without explanations, translations, or clean PDF export.
- **Privacy trade-offs** from uploading unpublished drafts to cloud SaaS readers.

**PaperLens** unifies the entire research reading workflow into one **100% local-first** workspace. Your PDFs, notes, and caches stay on disk; core reading, BM25 Q&A, offline mindmaps, and annotations work with zero API keys; and plugging in any OpenAI-compatible API (DeepSeek, Qwen, SiliconFlow, OpenAI, or local LLMs) unlocks full bilingual translation and AI reading guidance.

<div align="center">
  <img src="docs/assets/guide-light.png" alt="PaperLens Light Workspace: AI Chinese Reading Guide and pinned Figure 1 inspector" width="100%" />
  <p><sub>Light Mode: Collapsible AI reading guide (TL;DR / Background / Methods / Results) paired with pinned Figure 1 inspection</sub></p>
</div>

---

## ✨ Key Features

### 1. Side-by-Side Original + Translated PDF (Layout-Preserved, 7 Languages)
- Switch to **`Split PDF`** for a full-width, page-aligned dual PDF view (automatically collapses sidebars for maximum reading space, toggleable anytime).
- Built on PyMuPDF text-only redaction (`PDF_REDACT_IMAGE_NONE` + `PDF_REDACT_LINE_ART_NONE`) and `insert_htmlbox`: figures, vector diagrams, and table rules stay intact while prose blocks are replaced with crisp, selectable translated vector text.
- Choose freely among **Simplified Chinese (`zh`), English (`en`), Japanese (`ja`), Korean (`ko`), French (`fr`), German (`de`), and Spanish (`es`)**, with per-page disk caching, batch full-paper translation, and 1-click **Export Translated PDF**.

### 2. AI Key-Idea Highlights with Translation & Rationale Cards
- Automatically generates a structured reading guide (**TL;DR, Background, Core Methods, Quantitative Results**) when opening a paper.
- Marks the most critical sentences directly on original PDF pages in teal; clicking any highlight (or **Next Key Idea**) jumps to its dedicated **`✨ AI Key Idea`** card in the right sidebar showing **Original Quote + Chinese Translation + Why Highlighted**, with 1-click **Save to My Notes**.

### 3. Draggable Bilingual Logic Map
- Builds a structured 5-pillar research mindmap (*Research Problem → Motivation & Gap → Core Method → Key Experiments → Limitations*).
- Displays bilingual node labels with instant **`Bilingual / Original / Chinese`** switching, pan/zoom controls, expand/collapse all, and click-to-jump section navigation.

### 4. Pinned Figure, Table & Equation Inspector
- Automatically extracts figures, tables, and equations (with optional local/cloud **MinerU** precision upgrade and **KaTeX** formula rendering).
- Hover or click inline citations to pin the cropped figure/table in the right inspector without losing your reading position.

### 5. Zotero-Style Native PDF Annotations & Export
- Highlight text directly on the original PDF in 4 colors, translate inline into Chinese and save in one click, or use **Area Select** to box figures and equations.
- Filter annotation cards by tag or color, edit inline notes, or write freeform Markdown notes with live preview.
- **Export Annotated PDF** embeds clickable native highlights, area boxes, sticky notes, and a paginated bilingual summary appendix; **Export Markdown** outputs Obsidian-ready notes.

### 6. Local-First, arXiv Import & Portable Static Demo
- Drag-and-drop local PDFs, fetch directly via **arXiv ID / URL** (e.g. `1706.03762`), or import MinerU output folders.
- Built-in offline **BM25 (English + CJK bigrams)** source-grounded Q&A and extractive digests.
- Build a zero-backend portable demo site via `npm run build:demo`.

---

## 🚀 Quick Start

**Requirements**: Python `3.10+` and Node.js `20.19+` (or `22.12+`).

### Windows (One-Click)
```powershell
git clone https://github.com/Miya555orz/PaperLens.git
cd PaperLens
.\start.bat
```
First launch automatically creates `.venv`, installs dependencies, and opens **`http://127.0.0.1:5173/`**.

### Docker Compose (One-Command Deployment)
```bash
git clone https://github.com/Miya555orz/PaperLens.git
cd PaperLens
docker compose up -d --build
```
Open **`http://localhost:8000`** — single container serving both the React UI and FastAPI backend with bundled CJK fonts and persistent `./data` storage.

### Manual Start (Windows / macOS / Linux)

**Backend (FastAPI + PyMuPDF on port `8000`)**
```bash
python -m venv .venv
# macOS / Linux:
source .venv/bin/activate
pip install -r backend/requirements.txt
uvicorn backend.main:app --host 127.0.0.1 --port 8000

# Windows PowerShell:
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

**Frontend (React + Vite on port `5173`)**
```bash
cd frontend
npm ci
npm run dev
```

Open **`http://127.0.0.1:5173/`** in your browser.

---

## ⚙️ Optional AI & MinerU Setup

Open **Settings (⚙️)** in the top bar to pick a preset provider, enter your API key, and run **Test Connection**:

| Preset | Base URL | Example Model |
| :--- | :--- | :--- |
| **DeepSeek** | `https://api.deepseek.com/v1` | `deepseek-chat` |
| **Qwen (DashScope)** | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-plus` |
| **SiliconFlow** | `https://api.siliconflow.cn/v1` | `Qwen/Qwen2.5-72B-Instruct` |
| **OpenAI / Compatible** | `https://api.openai.com/v1` | `gpt-4o-mini` |

Settings are stored locally in your browser (or provided via `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` environment variables).

---

## 🏗 Architecture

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

## 🧪 Verification & Contributing

```bash
# Run all 17 backend unit & integration tests
python -m pytest -v

# Type-check & build frontend + static demo
cd frontend
npm run build
npm run build:demo
```

See [CONTRIBUTING.md](./CONTRIBUTING.md) for development guidelines and PR checklist.

---

## 📄 License & Credits

Released under the [MIT License](./LICENSE).

Built with [PyMuPDF](https://pymupdf.readthedocs.io/), [PDF.js](https://mozilla.github.io/pdf.js/), [Markmap](https://markmap.js.org/), [FastAPI](https://fastapi.tiangolo.com/), [KaTeX](https://katex.org/), and [MinerU](https://github.com/opendatalab/MinerU).

<div align="center">
  <br />
  If <strong>PaperLens</strong> makes reading research papers faster and calmer, please consider giving it a ⭐ <strong>Star</strong>!
</div>
