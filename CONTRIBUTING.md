# Contributing to PaperLens · 参与贡献

感谢你关注 **PaperLens**！无论你是修复一个解析边界、优化 PDF 排版，还是新增学术工作流功能，都非常欢迎提交 Issue 和 Pull Request。

Thank you for your interest in **PaperLens**! Bug reports, parser improvements, UI refinements, and new research workflow features are all warmly welcome.

---

## Development Setup · 本地开发环境

**Prerequisites / 环境要求**
- Python 3.10+
- Node.js 20.19+ or 22.12+

### 1. Backend (FastAPI + PyMuPDF)
```bash
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt pytest
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload

# macOS / Linux:
source .venv/bin/activate
pip install -r backend/requirements.txt pytest
uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
```

### 2. Frontend (React + Vite + TypeScript)
```bash
cd frontend
npm ci
npm run dev
```

Open `http://127.0.0.1:5173/`. Vite proxies `/api` and `/static` directly to FastAPI on port `8000`.

---

## Testing & Verification · 测试与构建

Before opening a PR, please verify both backend tests and frontend production builds pass:

```bash
# Backend unit & integration tests (17 tests)
python -m pytest -v

# Frontend TypeScript check + production & static demo builds
cd frontend
npm run build
npm run build:demo
```

---

## Guidelines · 提交规范

- **Local-first & Privacy-first**: Never commit `data/`, `.env`, user PDFs, or real API keys. Always use mocked LLM clients in `pytest`.
- **Windows-safe PyMuPDF**: Open PDFs with `fitz.open(stream=path.read_bytes(), filetype="pdf")` to avoid Windows `WinError 32` file-handle locks.
- **Bilingual UI (`zh` + `en`)**: Add both Chinese and English strings in `frontend/src/i18n.ts` for any user-visible UI text.
- **Light & Dark themes**: Verify new UI components in both light and dark modes (`[data-theme="dark"]`).
- **Commit messages**: Prefer concise conventional commits (`feat:`, `fix:`, `docs:`, `test:`, `refactor:`).
