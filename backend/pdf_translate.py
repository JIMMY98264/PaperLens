import html
import json
import re
from dataclasses import dataclass
from pathlib import Path

import pymupdf as fitz

from . import research
from .models import PaperDocument

TARGET_LANGUAGES: dict[str, tuple[str, str]] = {
    "zh": ("Simplified Chinese", "简体中文"),
    "en": ("English", "English"),
    "ja": ("Japanese", "日本語"),
    "ko": ("Korean", "한국어"),
    "fr": ("French", "Français"),
    "de": ("Deutsch", "Deutsch"),
    "es": ("Spanish", "Español"),
}

LANG_FONT_FAMILY: dict[str, str] = {
    "zh": '"Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", "SimHei", sans-serif',
    "ja": '"Yu Gothic", "Meiryo", "Noto Sans CJK JP", sans-serif',
    "ko": '"Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans CJK KR", sans-serif',
}

HEADING_RE = re.compile(r"^(?:\d+(?:\.\d+)*\.?\s+\S+|abstract|introduction|background|related work|method|methods|experiments?|results?|discussion|conclusion|references|acknowledg\w*|摘要|引言|背景|方法|实验|结果|结论|参考文献)$", re.I)
CITATION_ONLY_RE = re.compile(r"^[\[\]\(\)\d,\s\-–—.]+$")


@dataclass(frozen=True)
class PageBlock:
    id: str
    rect: fitz.Rect
    text: str
    font_size: float
    bold: bool
    centered: bool


def normalize_lang(lang: str) -> str:
    code = (lang or "zh").strip().lower()
    if code not in TARGET_LANGUAGES:
        raise ValueError(f"Unsupported target language: {lang}")
    return code


def _protected_figure_rects(page: fitz.Page) -> list[fitz.Rect]:
    bounds = page.rect
    protected: list[fitz.Rect] = []
    for info in page.get_image_info(xrefs=False):
        rect = fitz.Rect(info["bbox"]) & bounds
        if rect.width >= 36 and rect.height >= 36 and rect.get_area() < 0.85 * bounds.get_area():
            protected.append(rect)
    try:
        clusters = page.cluster_drawings(x_tolerance=6, y_tolerance=6)
    except Exception:
        clusters = []
    for box in clusters:
        rect = fitz.Rect(box) & bounds
        # Protect multi-element vector figures/charts while ignoring thin rules or full-page borders.
        if rect.width >= 85 and rect.height >= 65 and rect.get_area() < 0.78 * bounds.get_area():
            protected.append(rect)
    return protected


def _inside_protected(rect: fitz.Rect, protected: list[fitz.Rect]) -> bool:
    area = rect.get_area()
    if area <= 0:
        return False
    for box in protected:
        if (rect & box).get_area() / area > 0.35:
            return True
    return False


def _clean_block_text(block: dict) -> tuple[str, float, bool]:
    lines_out: list[str] = []
    sizes: list[tuple[float, int]] = []
    bold_chars = 0
    total_chars = 0
    for line in block.get("lines", ()):
        parts: list[str] = []
        for span in line.get("spans", ()):
            raw = span.get("text", "")
            if not raw:
                continue
            parts.append(raw)
            count = len(raw.strip())
            if count:
                sizes.append((float(span.get("size", 10.0)), count))
                total_chars += count
                font = str(span.get("font", "")).lower()
                flags = int(span.get("flags", 0))
                if (flags & 16) or "bold" in font or "medi" in font or "black" in font:
                    bold_chars += count
        joined = "".join(parts).strip()
        if joined:
            lines_out.append(joined)
    merged = ""
    for line in lines_out:
        if not merged:
            merged = line
        elif merged.endswith("-") and len(merged) >= 2 and merged[-2].isalpha() and line[0].islower():
            merged = merged[:-1] + line
        else:
            merged += " " + line
    merged = " ".join(merged.split())
    if sizes:
        weighted = sum(sz * weight for sz, weight in sizes) / max(1, sum(weight for _, weight in sizes))
    else:
        weighted = 10.0
    is_bold = total_chars > 0 and (bold_chars / total_chars) >= 0.65
    return merged, max(7.0, min(22.0, weighted)), is_bold


def _is_translatable(text: str, rect: fitz.Rect, page_rect: fitz.Rect) -> bool:
    if not text or len(text) < 4:
        return False
    # Ignore vertical margin watermarks (e.g., arXiv sidebar stamps).
    if rect.width < 28 and rect.height > 90:
        return False
    # Ignore isolated page numbers in top/bottom margins.
    if (rect.y1 < 44 or rect.y0 > page_rect.height - 44) and len(text) < 20:
        return False
    if CITATION_ONLY_RE.match(text):
        return False
    # Keep author/affiliation email blocks in original form.
    if "@" in text and len(text) < 95:
        return False
    letters = sum(1 for ch in text if ch.isalpha() or ("\u3400" <= ch <= "\u9fff") or ("\u3040" <= ch <= "\u30ff") or ("\uac00" <= ch <= "\ud7af"))
    non_space = sum(1 for ch in text if not ch.isspace())
    if non_space == 0:
        return False
    ratio = letters / non_space
    # Keep headings even if relatively short, otherwise require meaningful prose.
    if HEADING_RE.match(text) and letters >= 3:
        return True
    if len(text) < 16 or letters < 8:
        return False
    if ratio < 0.42:
        return False
    return True


def extract_page_blocks(page: fitz.Page) -> list[PageBlock]:
    bounds = page.rect
    protected = _protected_figure_rects(page)
    raw = page.get_text("dict", flags=fitz.TEXT_DEHYPHENATE | fitz.TEXTFLAGS_TEXT)
    blocks: list[PageBlock] = []
    for block in raw.get("blocks", ()):
        if block.get("type") != 0:
            continue
        rect = fitz.Rect(block["bbox"]) & bounds
        if rect.is_empty or _inside_protected(rect, protected):
            continue
        text, font_size, is_bold = _clean_block_text(block)
        if not _is_translatable(text, rect, bounds):
            continue
        # Detect roughly centered title/caption blocks.
        center_offset = abs((rect.x0 + rect.x1) / 2 - bounds.width / 2)
        centered = center_offset < bounds.width * 0.06 and rect.width < bounds.width * 0.84 and font_size >= 11.5
        blocks.append(PageBlock(
            id=f"b{len(blocks)}",
            rect=rect,
            text=text,
            font_size=font_size,
            bold=is_bold,
            centered=centered,
        ))
    return blocks


def _chunk_blocks(blocks: list[PageBlock], max_chars: int = 5500) -> list[list[PageBlock]]:
    chunks: list[list[PageBlock]] = []
    current: list[PageBlock] = []
    size = 0
    for block in blocks:
        if current and size + len(block.text) > max_chars:
            chunks.append(current)
            current, size = [], 0
        current.append(block)
        size += len(block.text)
    if current:
        chunks.append(current)
    return chunks


async def translate_blocks(
    blocks: list[PageBlock],
    target_lang: str,
    settings: research.LLMSettings,
) -> dict[str, str]:
    lang_code = normalize_lang(target_lang)
    lang_name = TARGET_LANGUAGES[lang_code][0]
    if not blocks:
        return {}
    if not research.provider_settings(settings)[0]:
        raise research.ProviderError("missing_api_key", "Configure an API key in AI Settings.")
    translated: dict[str, str] = {}
    instructions = (
        f"Translate every JSON value into natural, concise academic {lang_name}. "
        "Keep equations, math symbols, citations like [1] or (Vaswani et al., 2017), URLs, and standard technical "
        "acronyms intact. Keep translations concise so they fit the original PDF layout box. "
        "If a block is already in the target language, return it cleanly as-is. "
        "Return ONLY one valid JSON object mapping the exact same keys to translated strings."
    )
    for chunk in _chunk_blocks(blocks):
        payload = {block.id: block.text for block in chunk}
        reply = research.parse_json(await research.complete(settings, instructions, json.dumps(payload, ensure_ascii=False)))
        if not isinstance(reply, dict):
            raise research.ProviderError("invalid_response", "The provider did not return valid translated blocks.")
        for block in chunk:
            value = reply.get(block.id)
            if isinstance(value, str) and value.strip():
                translated[block.id] = " ".join(value.split())
    return translated


def render_translated_page_pdf(
    original_pdf_bytes: bytes,
    page_number: int,
    blocks: list[PageBlock],
    translations: dict[str, str],
    target_lang: str,
) -> bytes:
    lang_code = normalize_lang(target_lang)
    font_family = LANG_FONT_FAMILY.get(lang_code, '"Segoe UI", "Helvetica Neue", Arial, sans-serif')
    with fitz.open(stream=original_pdf_bytes, filetype="pdf") as src:
        if not 1 <= page_number <= len(src):
            raise ValueError(f"Page {page_number} out of range (1..{len(src)}).")
        out = fitz.open()
        out.insert_pdf(src, from_page=page_number - 1, to_page=page_number - 1)
        page = out[0]
        bounds = page.rect
        to_replace = [block for block in blocks if translations.get(block.id)]
        if to_replace:
            for block in to_replace:
                # Pad redaction slightly so descenders/ascenders of original glyphs are cleanly removed.
                redact_rect = fitz.Rect(
                    max(0.0, block.rect.x0 - 0.8),
                    max(0.0, block.rect.y0 - 0.8),
                    min(bounds.width, block.rect.x1 + 0.8),
                    min(bounds.height, block.rect.y1 + 0.8),
                )
                page.add_redact_annot(redact_rect, fill=(1, 1, 1))
            page.apply_redactions(
                images=fitz.PDF_REDACT_IMAGE_NONE,
                graphics=fitz.PDF_REDACT_LINE_ART_NONE,
            )
            for block in to_replace:
                text = translations[block.id]
                # Give slightly extra vertical breathing room when safe (e.g., short single lines),
                # while insert_htmlbox automatically scales down if translated text is longer.
                extra_h = 3.0 if block.rect.height < block.font_size * 1.9 else 1.5
                box = fitz.Rect(
                    block.rect.x0,
                    block.rect.y0,
                    block.rect.x1,
                    min(bounds.height - 4.0, block.rect.y1 + extra_h),
                )
                base_size = round(max(7.2, min(18.0, block.font_size * (0.94 if lang_code in {"zh", "ja", "ko"} else 0.96))), 2)
                weight = "700" if block.bold else "400"
                align = "center" if block.centered else "left"
                css = (
                    f"* {{ margin: 0; padding: 0; font-family: {font_family}; "
                    f"font-size: {base_size}pt; font-weight: {weight}; line-height: 1.28; "
                    f"color: #141820; text-align: {align}; word-break: break-word; }}"
                )
                safe_html = f"<div>{html.escape(text)}</div>"
                page.insert_htmlbox(box, safe_html, css=css)
        data = out.tobytes(garbage=3, deflate=True)
        out.close()
        return data


def cache_dir(paper_folder: Path, target_lang: str) -> Path:
    return paper_folder / "bilingual_pdf" / normalize_lang(target_lang)


def cached_page_path(paper_folder: Path, target_lang: str, page_number: int) -> Path:
    return cache_dir(paper_folder, target_lang) / f"page_{page_number}.pdf"


def list_cached_pages(paper_folder: Path, target_lang: str) -> list[int]:
    folder = cache_dir(paper_folder, target_lang)
    if not folder.is_dir():
        return []
    pages = []
    for item in folder.glob("page_*.pdf"):
        match = re.fullmatch(r"page_(\d+)\.pdf", item.name)
        if match:
            pages.append(int(match.group(1)))
    return sorted(pages)


def build_merged_translated_pdf(original_pdf_bytes: bytes, paper_folder: Path, target_lang: str) -> bytes:
    """Merge cached translated pages with original pages (fallback for untranslated pages) into one downloadable PDF."""
    lang_code = normalize_lang(target_lang)
    with fitz.open(stream=original_pdf_bytes, filetype="pdf") as src:
        merged = fitz.open()
        for page_index in range(len(src)):
            cached = cached_page_path(paper_folder, lang_code, page_index + 1)
            if cached.is_file():
                try:
                    with fitz.open(stream=cached.read_bytes(), filetype="pdf") as page_doc:
                        if len(page_doc) > 0:
                            merged.insert_pdf(page_doc, from_page=0, to_page=0)
                            continue
                except (OSError, RuntimeError, ValueError):
                    pass
            merged.insert_pdf(src, from_page=page_index, to_page=page_index)
        data = merged.tobytes(garbage=3, deflate=True)
        merged.close()
        return data
