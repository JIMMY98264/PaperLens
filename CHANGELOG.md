# Changelog

All notable changes to **PaperLens** are documented in this file.

## [3.2.0] - 2026-12-07
### Added
- **Multi-Paper Library Tags & Cross-Paper Semantic Search**: Tag management (`PATCH /api/papers/{id}/library`), bibliographic metadata editor, and cross-paper hybrid BM25 + LLM bilingual semantic search (`POST /api/papers/search`) with cross-paper synthesis answers and click-to-jump navigation.
- **BibTeX Export/Import & Zotero Web API v3 Bidirectional Sync**: Single-paper and library-wide `.bib` export, BibTeX metadata/tag import, and two-way Zotero sync (pulling tags, bibliographic metadata, and child notes; pushing tags and PaperLens reading notes; listing remote arXiv papers for 1-click import).
- **Docker Compose Deployment**: Multi-stage `Dockerfile` (Node 22 + Python 3.11 + `fonts-noto-cjk`), FastAPI SPA static serving, `docker-compose.yml`, `.dockerignore`, and `.env.example`.

## [3.1.0] - 2026-12-07
### Added
- **Side-by-Side Bilingual PDF (`对照 PDF`)**: Layout-preserving translated PDF rendered alongside the original PDF using PyMuPDF text-only redaction (`PDF_REDACT_IMAGE_NONE` + `PDF_REDACT_LINE_ART_NONE`) and `insert_htmlbox`, protecting figures/tables/diagrams.
- **7 Target Languages**: Selectable PDF translation into Simplified Chinese (`zh`), English (`en`), Japanese (`ja`), Korean (`ko`), French (`fr`), German (`de`), and Spanish (`es`), with per-page disk caching, batch translation, and full merged **Export Translated PDF**.
- **AI Core-Idea Highlight Cards**: Every teal auto-highlighted core sentence on the original PDF now carries an academic Chinese translation and concise highlight reason (`高亮原因`), bidirectionally linked with interactive cards in the right sidebar and 1-click **"Save to My Notes"**.
- **AI Chinese Reading Guide & Bilingual Mindmap**: Automatic cached Chinese summary (`核心结论 / 背景痛点 / 核心方法 / 实验结论`) and node-by-node bilingual mindmap with instant `双语 / 原文 / 中文` mode switcher.
- **Open-Source Release**: Added MIT `LICENSE`, GitHub Actions CI (`pytest` + `tsc`/`vite build`), issue/PR templates, `CONTRIBUTING.md`, and bilingual showcase READMEs.

## [3.0.0] - 2026-12-07
### Added
- **Zotero-style Native PDF Selection & Annotations**: Direct text highlighting on original PDF via `pdf.js` TextLayer, 4-color highlight swatches, inline English-to-Chinese translation bubble, and **Area Select** for figures/equations.
- **AI Provider Presets & Connection Testing**: One-click presets for DeepSeek, Qwen, SiliconFlow, and OpenAI with live connection testing and explicit error diagnostics.
- **Custom Reading Font Picker**: Switch font presets or enter any locally installed font in Reflow mode with persistence.
- **Annotated PDF Export**: Embeds native clickable PDF highlights, area boxes, sticky notes, and a paginated CJK summary appendix.

## [2.0.0] - 2026-12-07
### Added
- **Original PDF + Reflow Dual Reading**: HiDPI PDF canvas rendering alongside clean reflowed text with section bilingual translation and selection tools (`Explain / Translate / Quote`).
- **arXiv & MinerU Import**: Direct arXiv ID/URL fetch and optional MinerU CLI/Cloud precision upgrade with KaTeX formula rendering.
- **Grounded Q&A & Digest**: Offline BM25 (English + CJK bigrams) source-grounded retrieval and one-page research digest.
- **Static Demo Export**: Portable zero-backend static showcase build (`dist-demo`).
