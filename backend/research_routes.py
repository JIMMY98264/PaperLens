import asyncio
import json
import re
import tempfile
from pathlib import Path
from time import perf_counter
from urllib.parse import quote

from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from . import pdf_translate, research
from .models import Digest, PaperSummary

router = APIRouter(prefix="/api/papers")
requests = [asyncio.Lock() for _ in range(32)]


class SummaryResult(PaperSummary):
    available: bool
    reason: str | None = None
    error: str | None = None
    status: int | None = None


@router.get("/ai/status")
def ai_status():
    return {"available": bool(research.provider_settings(research.LLMSettings())[0])}


@router.post("/{paper_id}/summary", response_model=SummaryResult)
async def paper_summary(paper_id: str, request: research.GenerationRequest | None = None):
    from .main import LOCK, PAPERS, atomic_text, read

    request = request or research.GenerationRequest()
    async with requests[hash((paper_id, "summary")) % len(requests)]:
        paper = read(paper_id)
        cached = paper.ai_summary
        issue = {}
        proposals = []
        stale_ideas = bool(cached and cached.idea_highlights and any(not item.reason for item in cached.idea_highlights))
        if cached and cached.source == "llm" and not request.force and not stale_ideas:
            summary = cached
        else:
            try:
                if not research.provider_settings(request.settings)[0]:
                    raise research.ProviderError("missing_api_key", "Configure an API key in AI Settings.")
                summary, proposals = await research.generate_summary(paper, request.settings)
            except research.ProviderError as exc:
                issue = exc.details()
                summary = cached or research.offline_summary(paper)
        if summary.idea_highlights is None or any(not item.reason for item in summary.idea_highlights):
            def locate():
                with LOCK:
                    return research.locate_ideas(paper, PAPERS / paper_id / "original.pdf", proposals)

            summary = summary.model_copy(update={"idea_highlights": await run_in_threadpool(locate)})
        if not summary.reviewer_walkthrough and cached and cached.reviewer_walkthrough:
            summary = summary.model_copy(update={"reviewer_walkthrough": cached.reviewer_walkthrough})
        if summary != cached:
            with LOCK:
                current = read(paper_id)
                current.ai_summary = summary
                atomic_text(PAPERS / paper_id / "paper.json", current.model_dump_json(indent=2))
        return SummaryResult(**summary.model_dump(), available=summary.source == "llm", **issue)


@router.post("/{paper_id}/walkthrough")
async def paper_walkthrough(paper_id: str, request: research.GenerationRequest | None = None):
    from .main import LOCK, PAPERS, atomic_text, read

    request = request or research.GenerationRequest()
    async with requests[hash((paper_id, "walkthrough")) % len(requests)]:
        paper = read(paper_id)
        cached = paper.ai_summary
        issue = {}
        existing = cached.reviewer_walkthrough if cached else ""
        if existing and not request.force:
            return {"walkthrough": existing, "source": "llm", "available": True}
        try:
            if not research.provider_settings(request.settings)[0]:
                raise research.ProviderError("missing_api_key", "Configure an API key in AI Settings.")
            walkthrough = await research.generate_reviewer_walkthrough(paper, request.settings)
            source = "llm"
        except research.ProviderError as exc:
            issue = exc.details()
            walkthrough = existing or research.offline_reviewer_walkthrough(paper)
            source = "llm" if existing else "offline"
        if source == "llm" and walkthrough != existing:
            with LOCK:
                current = read(paper_id)
                base = current.ai_summary or research.offline_summary(current)
                current.ai_summary = base.model_copy(update={"reviewer_walkthrough": walkthrough})
                atomic_text(PAPERS / paper_id / "paper.json", current.model_dump_json(indent=2))
        return {"walkthrough": walkthrough, "source": source, "available": source == "llm", **issue}


@router.post("/{paper_id}/mindmap/bilingual")
async def bilingual_mindmap(paper_id: str, request: research.GenerationRequest | None = None):
    from .main import LOCK, PAPERS, atomic_text, read

    request = request or research.GenerationRequest()
    async with requests[hash((paper_id, "mindmap-zh")) % len(requests)]:
        paper = read(paper_id)
        if paper.mindmap_zh_complete and not request.force:
            return {"translations": paper.mindmap_zh, "complete": True}
        if not research.provider_settings(request.settings)[0]:
            return {"translations": paper.mindmap_zh, "complete": paper.mindmap_zh_complete, "reason": "missing_api_key"}
        existing = {} if request.force else paper.mindmap_zh
        translated, complete, issue = await research.translate_mindmap(paper, request.settings, existing)
        if issue and request.force:
            translated = {**paper.mindmap_zh, **translated}
            complete = paper.mindmap_zh_complete
        with LOCK:
            current = read(paper_id)
            if current.mindmap_markdown != paper.mindmap_markdown:
                return {"translations": current.mindmap_zh, "complete": current.mindmap_zh_complete}
            current.mindmap_zh = translated
            current.mindmap_zh_complete = complete
            atomic_text(PAPERS / paper_id / "paper.json", current.model_dump_json(indent=2))
        return {"translations": translated, "complete": complete, **(issue.details() if issue else {})}


async def text_completion(settings, prompt, source):
    try:
        answer = await research.complete(settings, prompt, source)
    except research.ProviderError as exc:
        return {"text": None, "available": False, **exc.details()}
    return {"text": answer, "available": bool(answer)}


@router.post("/llm/test")
async def test_connection(settings: research.LLMSettings):
    started = perf_counter()
    _, _, model = research.provider_settings(settings)
    try:
        await research.complete(settings, "", "Reply OK", max_tokens=1)
    except research.ProviderError as exc:
        return {"ok": False, **exc.details()}
    return {"ok": True, "model": model, "latency_ms": round((perf_counter() - started) * 1000)}


@router.post("/{paper_id}/translate")
async def translate(paper_id: str, request: research.TranslationRequest):
    from .main import LOCK, PAPERS, atomic_text, read

    paper = read(paper_id)
    if request.section_id is None:
        if not request.text.strip():
            raise HTTPException(422, "Choose a section or select text to translate.")
        target = request.target or research.target_language(request.text)
        response = await text_completion(request.settings,
            f"Translate only the selection into {'English' if target == 'en' else 'Simplified Chinese'}. "
            "Use concise academic language and the context for terminology. Return only the translation.",
            json.dumps({"selection": request.text, "context": request.context}, ensure_ascii=False))
        return {"target": target, **response}

    async with requests[hash((paper_id, request.section_id)) % len(requests)]:
        paper = read(paper_id)
        section = next((section for section in paper.sections if section.id == request.section_id), None)
        if section is None:
            raise HTTPException(404, "Section not found.")
        target = research.target_language(" ".join(p.text for p in section.paragraphs))
        key = f"{section.id}:{target}"
        cached = paper.translations.get(key, {})
        translated, issue = await research.translate_section(section, target, request.settings, existing=cached)
        if translated != cached:
            with LOCK:
                current = read(paper_id)
                if current.parser_engine == paper.parser_engine:
                    current.translations[key] = translated
                    atomic_text(PAPERS / paper_id / "paper.json", current.model_dump_json(indent=2))
        missing = sum(bool(p.text.strip()) and p.id not in translated for p in section.paragraphs)
        return {"target": target, "paragraphs": translated, "available": bool(translated) or not missing,
                "missing": missing, **(issue.details() if issue else {})}


@router.post("/{paper_id}/explain")
async def explain(paper_id: str, request: research.ExplainRequest):
    from .main import read

    read(paper_id)
    language = "Simplified Chinese" if request.lang == "zh" else "English"
    return await text_completion(request.settings, f"Explain the selected term in {language} in two or three "
        "sentences using its source context. Say if this context is insufficient.",
        json.dumps({"selection": request.text, "context": request.context}, ensure_ascii=False))


@router.post("/{paper_id}/digest", response_model=Digest)
async def digest(paper_id: str, request: research.ResearchRequest | None = None):
    from .main import LOCK, PAPERS, atomic_text, read

    request = request or research.ResearchRequest()
    mode = "llm" if research.provider_settings(request.settings)[0] else "offline"
    key = f"{request.lang}:{mode}:v2"
    async with requests[hash((paper_id, key)) % len(requests)]:
        paper = read(paper_id)
        cached = paper.digests.get(key)
        if cached is not None:
            return cached
        result = await research.make_digest(paper, request)
        with LOCK:
            current = read(paper_id)
            if current.parser_engine == paper.parser_engine:
                current.digests[key] = result
                atomic_text(PAPERS / paper_id / "paper.json", current.model_dump_json(indent=2))
        return result


@router.post("/{paper_id}/qa")
async def qa(paper_id: str, request: research.Question):
    from .main import read

    return await research.answer_question(read(paper_id), request)


class TranslatePdfPageRequest(BaseModel):
    page: int = Field(ge=1)
    lang: str = "zh"
    force: bool = False
    settings: research.LLMSettings = Field(default_factory=research.LLMSettings)


@router.get("/{paper_id}/pdf/translate/status")
def translated_pdf_status(paper_id: str, lang: str = "zh"):
    from .main import PAPERS, read

    paper = read(paper_id)
    try:
        lang_code = pdf_translate.normalize_lang(lang)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    return {
        "lang": lang_code,
        "page_count": paper.page_count,
        "cached_pages": pdf_translate.list_cached_pages(PAPERS / paper_id, lang_code),
        "languages": [{"code": code, "label": label} for code, (_, label) in pdf_translate.TARGET_LANGUAGES.items()],
    }


def _atomic_bytes(path: Path, data: bytes):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, mode="wb", delete=False) as temporary:
        tmp_path = Path(temporary.name)
        temporary.write(data)
    try:
        tmp_path.replace(path)
    finally:
        tmp_path.unlink(missing_ok=True)


def _safe_filename(title: str) -> str:
    cleaned = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', "", title).strip()
    return (cleaned or "PaperLens")[:100]


@router.post("/{paper_id}/pdf/translate/page")
async def translate_pdf_page(paper_id: str, request: TranslatePdfPageRequest):
    from .main import LOCK, PAPERS, read

    paper = read(paper_id)
    try:
        lang_code = pdf_translate.normalize_lang(request.lang)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    if not paper.has_pdf:
        raise HTTPException(404, "Original PDF not found.")
    if not 1 <= request.page <= paper.page_count:
        raise HTTPException(422, "Page number out of range.")
    folder = PAPERS / paper_id
    original_path = folder / "original.pdf"
    if not original_path.is_file():
        raise HTTPException(404, "Original PDF not found.")
    target_path = pdf_translate.cached_page_path(folder, lang_code, request.page)
    page_url = f"/api/papers/{paper_id}/pdf/translated/{lang_code}/{request.page}"

    async with requests[hash((paper_id, "pdf-page", lang_code, request.page)) % len(requests)]:
        is_current = pdf_translate.list_cached_pages(folder, lang_code)
        if request.page in is_current and target_path.is_file() and not request.force:
            return {"ok": True, "page": request.page, "lang": lang_code, "cached": True, "url": page_url}

        def extract():
            with LOCK:
                raw_bytes = original_path.read_bytes()
            import pymupdf as fitz
            with fitz.open(stream=raw_bytes, filetype="pdf") as doc:
                return raw_bytes, pdf_translate.extract_page_blocks(doc[request.page - 1])

        original_bytes, blocks = await run_in_threadpool(extract)
        try:
            translations = await pdf_translate.translate_blocks(blocks, lang_code, request.settings)
        except research.ProviderError as exc:
            return {"ok": False, "page": request.page, "lang": lang_code, **exc.details()}

        def render_and_save():
            rendered = pdf_translate.render_translated_page_pdf(
                original_bytes, request.page, blocks, translations, lang_code
            )
            with LOCK:
                pdf_translate.ensure_cache_version(folder, lang_code)
                _atomic_bytes(target_path, rendered)

        await run_in_threadpool(render_and_save)
        return {"ok": True, "page": request.page, "lang": lang_code, "cached": False, "url": page_url}


@router.get("/{paper_id}/pdf/translated/{lang}/{page}")
def get_translated_pdf_page(paper_id: str, lang: str, page: int):
    from .main import PAPERS, read

    paper = read(paper_id)
    try:
        lang_code = pdf_translate.normalize_lang(lang)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    if not 1 <= page <= paper.page_count:
        raise HTTPException(404, "Page out of range.")
    path = pdf_translate.cached_page_path(PAPERS / paper_id, lang_code, page)
    if not path.is_file():
        raise HTTPException(404, "Translated page not yet generated.")
    return Response(path.read_bytes(), media_type="application/pdf", headers={"Cache-Control": "no-store"})


@router.get("/{paper_id}/export/translated-pdf")
def export_translated_pdf(paper_id: str, lang: str = "zh", layout: str = "single", annotations: bool = True):
    from .main import PAPERS, read

    paper = read(paper_id)
    try:
        lang_code = pdf_translate.normalize_lang(lang)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    if layout not in ("single", "dual"):
        raise HTTPException(422, "layout must be 'single' or 'dual'.")
    folder = PAPERS / paper_id
    original_path = folder / "original.pdf"
    if not paper.has_pdf or not original_path.is_file():
        raise HTTPException(404, "Original PDF not found.")
    raw = original_path.read_bytes()
    if layout == "dual":
        data = pdf_translate.build_side_by_side_bilingual_pdf(
            raw, folder, lang_code, paper=paper, include_annotations=annotations
        )
        suffix = f"bilingual_{lang_code}"
    else:
        data = pdf_translate.build_merged_translated_pdf(
            raw, folder, lang_code, paper=paper, include_annotations=annotations
        )
        suffix = lang_code
    filename = f"{_safe_filename(paper.title)}_{suffix}.pdf"
    return Response(
        data,
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename=\"PaperLens_{suffix}.pdf\"; filename*=UTF-8''{quote(filename)}"},
    )
