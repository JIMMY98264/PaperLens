import json
import math
import re
import unicodedata
from collections import Counter
from html import unescape
from pathlib import Path
from typing import Any, Iterable, Literal

import pymupdf as fitz
from pydantic import BaseModel, Field

from .layout import COVER_LABEL
from .llm import LLMSettings
from .models import Digest, Evidence, HighlightRect, IdeaHighlight, PaperDocument, PaperSummary
from .provider import ProviderError, complete, provider_settings

Language = Literal["zh", "en"]


class ResearchRequest(BaseModel):
    settings: LLMSettings = Field(default_factory=LLMSettings)
    lang: Language = "zh"


class GenerationRequest(ResearchRequest):
    force: bool = False


class TranslationRequest(ResearchRequest):
    target: Language | None = None
    section_id: str | None = Field(default=None, max_length=100)
    text: str = Field(default="", max_length=6000)
    context: str = Field(default="", max_length=10000)


class ExplainRequest(ResearchRequest):
    text: str = Field(min_length=1, max_length=6000)
    context: str = Field(default="", max_length=10000)


class Question(ResearchRequest):
    question: str = Field(min_length=1, max_length=1500)


STOP = set("a an the and or to of in on is are was were what how why which does do did for from this that it with".split())
TERMS = re.compile(r"[\u3400-\u9fff]+|[a-z0-9]+")
DIGEST_PATTERNS = {
    "tldr": r"abstract|introduction|摘要|概述|引言",
    "contributions": r"contribut|novel|we (?:present|propose|introduce)|贡献|创新|提出",
    "method_points": r"method|framework|design|approach|方法|模型|框架|实现|设计",
    "key_results": r"experiment|result|evaluat|performance|实验|结果|评估|性能",
    "limitations": r"limitation|future work|we did not|局限|受限|不足|未来工作",
}


def target_language(text: str) -> Language:
    sample = text[:2500]
    han = len(re.findall(r"[\u3400-\u9fff]", sample))
    latin = len(re.findall(r"[a-zA-Z]", sample))
    return "en" if han > latin * .32 else "zh"


def terms(text: str) -> list[str]:
    output = []
    for chunk in TERMS.findall(unicodedata.normalize("NFKC", text).lower()):
        if "\u3400" <= chunk[0] <= "\u9fff":
            output += [chunk[i:i+2] for i in range(max(1, len(chunk) - 1))]
        elif chunk not in STOP:
            output.append(chunk)
    return output


def passages(paper: PaperDocument):
    for section in paper.sections:
        for paragraph in section.paragraphs:
            if paragraph.text.strip():
                yield section, Evidence(section_id=section.id, paragraph_id=paragraph.id,
                                        page=paragraph.page, text=paragraph.text)


def retrieve(paper: PaperDocument, query: str, limit: int = 5) -> list[Evidence]:
    query_terms = set(terms(query))
    if not query_terms:
        return []
    docs = [(record, Counter(terms(section.title + " " + record.text))) for section, record in passages(paper)]
    if not docs:
        return []
    sizes = [sum(counts.values()) for _, counts in docs]
    avg = sum(sizes) / len(docs) or 1
    frequency = Counter(term for _, counts in docs for term in query_terms.intersection(counts))
    ranked = []
    for (record, counts), size in zip(docs, sizes):
        score = 0.0
        for term in query_terms.intersection(counts):
            inverse = math.log1p((len(docs) - frequency[term] + .5) / (frequency[term] + .5))
            freq = counts[term]
            score += inverse * 2.5 * freq / (freq + 1.5 * (.25 + .75 * size / avg))
        if score:
            ranked.append((score, record))
    ranked.sort(key=lambda row: row[0], reverse=True)
    return [record for _, record in ranked[:limit]]


def offline_digest(paper: PaperDocument) -> Digest:
    records = list(passages(paper))
    cover_sections = {
        section.id for section, record in records if record.page == 1
        and record.text.partition("：")[1] and COVER_LABEL.fullmatch(record.text.partition("：")[0])
    }
    relevant = [(section, record) for section, record in records
                if not (record.page == 1 and section.id in cover_sections)]
    if relevant:
        records = relevant
    selected = {}
    for field, pattern in DIGEST_PATTERNS.items():
        ranked = []
        for section, record in records:
            if field == "limitations" and re.search(r"references|参考文献", section.title, re.I):
                continue
            if len(record.text) < 18 and not re.search(pattern, record.text, re.I):
                continue
            sentences = re.split(r"(?<=[。！？])|(?<=[.!?])\s+(?=[A-Z])", record.text)
            relevant = [sentence.strip() for sentence in sentences if re.search(pattern, sentence, re.I)]
            heading = bool(re.search(pattern, section.title, re.I))
            if heading or relevant:
                excerpt = next((sentence for sentence in relevant if len(sentence) >= 18), "")
                excerpt = excerpt or record.text.strip()
                ranked.append((2 * heading + bool(relevant), record.model_copy(update={"text": excerpt[:520]})))
        ranked.sort(key=lambda row: row[0], reverse=True)
        selected[field] = [record for _, record in ranked[:1 if field == "tldr" else 3]]
    if not selected["tldr"] and records:
        record = next((record for _, record in records if len(record.text) >= 70), records[0][1])
        selected["tldr"] = [record.model_copy(update={"text": record.text[:520]})]
    return Digest(**selected)


def parse_json(answer: str | None):
    if not answer:
        return None
    decoder = json.JSONDecoder()
    for start in re.finditer(r"\{", answer):
        try:
            value, _ = decoder.raw_decode(answer, start.start())
        except ValueError:
            continue
        if isinstance(value, dict):
            return value
    return None


def offline_summary(paper: PaperDocument) -> PaperSummary:
    digest = offline_digest(paper)
    background = next((record.text for section, record in passages(paper)
                       if re.search(r"background|motivation|related work|背景|相关工作", section.title, re.I)), "")
    return PaperSummary(
        tldr=digest.tldr[0].text if digest.tldr else "",
        background=background[:420],
        method_points=list(dict.fromkeys(record.text for record in digest.method_points[:3])),
        results=digest.key_results[0].text if digest.key_results else "",
    )


async def generate_summary(paper: PaperDocument, settings: LLMSettings) -> tuple[PaperSummary, list[Any]]:
    abstract = re.compile(r"^(abstract|摘要)(?:[:：.])?$", re.I)
    sections = sorted(paper.sections, key=lambda section: not bool(abstract.match(section.title.strip())))
    excerpts = []
    remaining = 14000
    for section in sections:
        if remaining <= 0:
            break
        if re.search(r"^(references|acknowledg|参考文献|致谢)", section.title, re.I):
            continue
        limit = 2500 if abstract.match(section.title.strip()) else 1100
        excerpt = "\n".join(p.text.strip() for p in section.paragraphs if p.text.strip())[:min(limit, remaining)]
        if excerpt:
            excerpts.append({"section": section.title[:200], "page": section.page, "excerpt": excerpt})
            remaining -= len(excerpt)
    answer = parse_json(await complete(settings,
        "Write a concise executive reading guide in clear academic Simplified Chinese using only the paper excerpts. "
        "Return exactly one JSON object with tldr (1–2 sentences on the contribution and problem solved), "
        "background (1–2 sentences on the research background and bottleneck), method_points (2–4 concise Chinese strings "
        "explaining core method or innovations), results (1–2 sentences with the reported quantitative results when available), "
        "and idea_quotes (up to 5 objects, each with quote, page, translation, and reason). Copy each quote as an "
        "exact original-language substring of one excerpt, preferably one sentence or clause each, to locate the main "
        "contributions and findings. For each idea_quotes item, set translation to a fluent academic Simplified Chinese "
        "translation of quote (leave empty if quote is already Simplified Chinese), and set reason to a concise 1-sentence "
        "Simplified Chinese explanation of why this sentence was highlighted as a core idea. "
        "Do not invent findings, metrics, or evidence. When the source does not report them, say so briefly in Chinese.",
        json.dumps({"title": paper.title, "excerpts": excerpts}, ensure_ascii=False)))
    if not isinstance(answer, dict):
        raise ProviderError("invalid_response", "The provider did not return a structured Chinese summary.")
    tldr, background, methods, results = (answer.get(key) for key in ("tldr", "background", "method_points", "results"))
    has_chinese = lambda value: isinstance(value, str) and bool(re.search(r"[\u3400-\u9fff]", value))
    if (not all(map(has_chinese, (tldr, background, results)))
            or not isinstance(methods, list) or len(methods) < 2 or not all(map(has_chinese, methods))):
        raise ProviderError("invalid_response", "The provider did not return a structured Chinese summary.")
    summary = PaperSummary(tldr=tldr.strip()[:420], background=background.strip()[:420],
                        method_points=[item.strip()[:220] for item in methods if item.strip()][:4],
                        results=results.strip()[:420], source="llm")
    ideas = answer.get("idea_quotes")
    return summary, ideas[:5] if isinstance(ideas, list) else []


def locate_ideas(paper: PaperDocument, path: Path, proposed: Iterable[Any] = ()) -> list[IdeaHighlight]:
    if not paper.has_pdf or not path.is_file():
        return []
    normalize = lambda text: " ".join(text.split())
    records = [(record.page, normalize(record.text)) for _, record in passages(paper)]
    candidates: list[tuple[int, str, str, str]] = []
    for item in proposed:
        if not isinstance(item, dict) or not isinstance(item.get("quote"), str):
            continue
        quote = normalize(item["quote"])
        if not 18 <= len(quote) <= 300:
            continue
        translation = normalize(item["translation"])[:600] if isinstance(item.get("translation"), str) else ""
        reason = normalize(item["reason"])[:320] if isinstance(item.get("reason"), str) else ""
        if not reason:
            reason = "AI 识别为本文的核心论点或关键发现。"
        matching_pages = [page for page, source in records if quote in source]
        page_hint = item.get("page")
        if isinstance(page_hint, int) and page_hint in matching_pages:
            candidates.append((page_hint, quote, translation, reason))
        elif matching_pages:
            candidates.append((matching_pages[0], quote, translation, reason))
    highlights = []
    visited = set()
    covered: dict[int, list[fitz.Rect]] = {}

    def match_candidates(pdf: fitz.Document, items: list[tuple[int, str, str, str]]):
        for number, quote, translation, reason in items:
            if len(highlights) >= 5:
                break
            if not 1 <= number <= len(pdf) or (number, quote) in visited:
                continue
            visited.add((number, quote))
            page = pdf[number - 1]
            bounds = page.rect
            boxes = [(quad.rect * page.rotation_matrix) & bounds for quad in page.search_for(quote, quads=True)]
            boxes = [box for box in boxes if not box.is_empty]
            if not boxes or any((box & old).get_area() > .5 * box.get_area()
                                for box in boxes for old in covered.get(number, ())):
                continue
            covered.setdefault(number, []).extend(boxes)
            highlights.append(IdeaHighlight(page=number, quote=quote, translation=translation, reason=reason, rects=[
                HighlightRect(x=box.x0 / bounds.width, y=box.y0 / bounds.height,
                              w=box.width / bounds.width, h=box.height / bounds.height) for box in boxes
            ]))

    offline_candidates: list[tuple[int, str, str, str]] = []
    digest = offline_digest(paper)
    offline_buckets = [
        (digest.tldr, "核心论点：来自论文摘要或总览，概括本文主旨。"),
        (digest.contributions[:1], "主要贡献：阐述本文提出的关键创新或解决的问题。"),
        (digest.method_points[:2], "核心方法：说明本文的关键模型架构、算法或机制设计。"),
        (digest.key_results[:2], "关键实验：呈现本文的主要实验评测结果或核心发现。"),
    ]
    for bucket, default_reason in offline_buckets:
        for record in bucket:
            sentence = re.split(r"(?<=[。！？])|(?<=[.!?])\s+(?=[A-Z])", normalize(record.text), maxsplit=1)[0]
            if len(sentence) > 245:
                sentence = sentence[:245].rsplit(" ", 1)[0] if " " in sentence[:245] else sentence[:245]
            if len(sentence) >= 18:
                offline_candidates.append((record.page, sentence, "", default_reason))
    try:
        with fitz.open(stream=path.read_bytes(), filetype="pdf") as pdf:
            match_candidates(pdf, candidates)
            if not highlights:
                match_candidates(pdf, offline_candidates)
    except (OSError, ValueError, RuntimeError):
        return highlights
    return highlights


def mindmap_labels(markdown: str) -> list[str]:
    labels = []
    for line in markdown.splitlines():
        item = re.match(r"^\s*(?:#{1,6}\s+|[-*+]\s+)(.+)", line)
        if not item:
            continue
        text = re.sub(r"\s*\[sec:sec_\d+\]\s*$", "", item[1])
        text = re.sub(r"\\([^\w\s])", r"\1", unescape(text))
        labels.append(" ".join(text.split()))
    return list(dict.fromkeys(label for label in labels if label and target_language(label) == "zh"))


async def translate_mindmap(paper: PaperDocument, settings: LLMSettings, existing: dict[str, str]):
    labels = [label for label in mindmap_labels(paper.mindmap_markdown) if label not in existing]
    translated = dict(existing)
    for offset in range(0, len(labels), 36):
        batch = {f"n{index}": label for index, label in enumerate(labels[offset:offset + 36], offset + 1)}
        try:
            response = parse_json(await complete(settings,
                "Translate these academic paper mindmap labels into short, natural Simplified Chinese. "
                "Preserve numbers, acronyms and referenced concepts. Return only one JSON object with exactly the "
                "supplied n-prefixed IDs as keys and plain Chinese text as values. Do not change the hierarchy.",
                json.dumps(batch, ensure_ascii=False)))
        except ProviderError as exc:
            return translated, False, exc
        if not isinstance(response, dict):
            return translated, False, ProviderError("invalid_response", "The provider returned no usable mindmap translations.")
        for key, label in batch.items():
            value = response.get(key)
            if isinstance(value, str) and (re.search(r"[\u3400-\u9fff]", value) or value.strip() == label):
                translated[label] = " ".join(value.split())[:260]
    complete_translation = all(label in translated for label in labels)
    issue = None if complete_translation else ProviderError("invalid_response", "The provider omitted some mindmap translations.")
    return translated, complete_translation, issue


async def translate_section(section, target: Language, settings: LLMSettings, existing=None):
    result = dict(existing or {})
    # Keep requests small enough for an ordinary provider's context window.
    remaining = iter(p for p in section.paragraphs if p.text.strip() and p.id not in result)
    current = next(remaining, None)
    issue = None
    while current is not None:
        originals = {}
        size = 0
        while current is not None and (not originals or size + len(current.text) <= 9500):
            originals[current.id] = current.text
            size += len(current.text)
            current = next(remaining, None)
        language = "academic Simplified Chinese" if target == "zh" else "academic English"
        try:
            answer = parse_json(await complete(settings, f"Translate every passage into {language}. Preserve notation and "
                "citation markers. Return one JSON object with the exact passage IDs as keys and translations as values.",
                json.dumps(originals, ensure_ascii=False)))
        except ProviderError as exc:
            issue = exc
            break
        matched = {key: answer[key].strip() for key in originals if isinstance(answer, dict)
                   and isinstance(answer.get(key), str) and answer[key].strip()}
        result.update(matched)
        if not matched:
            issue = ProviderError("invalid_response", "The provider did not return translations for the requested passages.")
            break
    return result, issue


async def make_digest(paper: PaperDocument, request: ResearchRequest) -> Digest:
    fallback = offline_digest(paper)
    evidence = {record.paragraph_id: record for field in DIGEST_PATTERNS for record in getattr(fallback, field)}
    if not evidence:
        return fallback
    language = "Simplified Chinese" if request.lang == "zh" else "English"
    prompt = (f"Write a concise research digest in {language} using only the given passages. Return a JSON object with "
              "tldr, contributions, method_points, key_results, limitations array keys. Each item has text and paragraph_id "
              "from the source. Leave unsupported fields empty.")
    try:
        answer = parse_json(await complete(request.settings, prompt,
            json.dumps({key: record.text for key, record in evidence.items()}, ensure_ascii=False)))
    except ProviderError:
        return fallback
    if not isinstance(answer, dict):
        return fallback
    output = {}
    for key in DIGEST_PATTERNS:
        items = answer.get(key)
        if not isinstance(items, list):
            return fallback
        output[key] = [evidence[item["paragraph_id"]].model_copy(update={"text": item["text"][:1200]})
                       for item in items[:4] if isinstance(item, dict) and isinstance(item.get("paragraph_id"), str)
                       and item["paragraph_id"] in evidence and isinstance(item.get("text"), str) and item["text"].strip()]
    return Digest(**output) if output["tldr"] else fallback


async def answer_question(paper: PaperDocument, request: Question):
    evidence = retrieve(paper, request.question)
    if not evidence:
        return {"answer": None, "evidence": []}
    language = "Simplified Chinese" if request.lang == "zh" else "English"
    source = {"question": request.question,
              "passages": {item.paragraph_id: item.text[:3400] for item in evidence}}
    try:
        answer = await complete(request.settings, f"Answer in {language} using only the passages. Cite claims in the form "
            "[p_12] with the exact supplied IDs. If the passages cannot answer, state that evidence is insufficient.",
            json.dumps(source, ensure_ascii=False))
    except ProviderError:
        answer = None
    ids = re.findall(r"\[(p_\d+)\]", answer or "")
    cited = [item for item in evidence if item.paragraph_id in ids]
    if answer and cited and len(set(ids)) == len(cited):
        return {"answer": answer, "evidence": cited}
    return {"answer": None, "evidence": evidence[:3]}
